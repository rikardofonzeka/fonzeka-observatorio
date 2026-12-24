export const familyRelations = {
    original: 'Documento original',
    aclaracion: 'Aclaración',
    modificacion: 'Modificación',
    adicion: 'Adición',
    sustitucion: 'Sustitución',
    derogacion: 'Derogación o abrogación',
    equivalente: 'Identificador documental equivalente',
    pendiente: 'Relación pendiente de confirmación',
};
const code = /^\d{7}$/, digest = /^[a-f0-9]{64}$/;
function date(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value + 'T12:00:00Z').toJSON()?.slice(0, 10) === value;
}
function note(value) {
    try {
        const u = new URL(value.url), c = value.codigo;
        return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
            (u.hostname === 'sidof.segob.gob.mx' && ['/notas/' + c, '/notas/docFuente/' + c, '/notas/getDoc/' + c].includes(u.pathname) ||
                ['www.dof.gob.mx', 'dof.gob.mx'].includes(u.hostname) && u.pathname === '/nota_detalle.php' && u.searchParams.get('codigo') === c);
    }
    catch {
        return false;
    }
}
function filled(...values) { return values.every(v => typeof v === 'string' && v.trim().length > 0); }
const key = (f) => JSON.stringify([f.institucion, f.materia, f.instrumento, f.oficio, f.fecha_oficio, f.periodo]);
export function classifyDocumentRelation(family, incoming, comparison, earlier) {
    if (key(family) !== key(comparison) || incoming.evidencia.oficio !== family.oficio)
        return 'pendiente';
    if (incoming.identificadores.length && earlier.identificadores.length &&
        incoming.identificadores[0].sha256 === earlier.identificadores[0].sha256)
        return 'equivalente';
    if (incoming.tipo === 'original' || incoming.tipo === 'pendiente' || incoming.antecedente !== earlier.id ||
        incoming.evidencia.sha256_antecedente !== earlier.identificadores[0]?.sha256)
        return 'pendiente';
    return incoming.tipo;
}
export function indexDocumentaryFamilies(raw) {
    if (raw?.schema !== 1 || !Array.isArray(raw.familias))
        throw Error('Registro de familias inválido.');
    const index = new Map(), seen = new Set();
    for (const familia of raw.familias) {
        if (!familia || !code.test(familia.id) || seen.has(familia.id) ||
            !filled(familia.institucion, familia.materia, familia.instrumento, familia.oficio, familia.periodo) || !date(familia.fecha_oficio) ||
            !Array.isArray(familia.actos) || familia.actos.filter(a => a.tipo === 'original' && a.id === familia.id).length !== 1)
            throw Error('Identidad o referencia común de familia inválida.');
        seen.add(familia.id);
        const acts = new Map(familia.actos.map(acto => [acto.id, acto]));
        if (acts.size !== familia.actos.length)
            throw Error('Actos duplicados dentro de la familia.');
        const hashes = new Set();
        for (const acto of familia.actos) {
            if (!Object.hasOwn(familyRelations, acto.tipo) || acto.tipo === 'equivalente' ||
                !filled(acto.vigencia, acto.evidencia?.localizador) || acto.evidencia.oficio !== familia.oficio ||
                !Array.isArray(acto.identificadores) || !acto.identificadores.some(x => x.codigo === acto.id) ||
                !acto.identificadores.some(x => x.codigo === acto.principal) ||
                (acto.tipo === 'original' && (acto.id !== familia.id || !!acto.antecedente)) ||
                (acto.tipo === 'pendiente' && acto.identificadores.length > 1))
                throw Error('Acto o función documental inválida.');
            const sha = acto.identificadores[0].sha256;
            if (hashes.has(sha))
                throw Error('Las huellas iguales se registran como identificadores de un solo acto.');
            hashes.add(sha);
            if (!['original', 'pendiente'].includes(acto.tipo)) {
                const earlier = acts.get(acto.antecedente ?? '');
                if (!earlier || earlier === acto || earlier.tipo === 'pendiente' ||
                    earlier.identificadores[0]?.fecha > acto.identificadores[0]?.fecha ||
                    classifyDocumentRelation(familia, acto, familia, earlier) !== acto.tipo)
                    throw Error('No se acreditó la relación con el antecedente.');
            }
            for (const identificador of acto.identificadores) {
                const { codigo, fecha, sha256 } = identificador;
                if (!code.test(codigo) || !date(fecha) || !digest.test(sha256) || sha !== sha256 || !note(identificador) || index.has(codigo))
                    throw Error('Identificador o equivalencia por huella inválida.');
                index.set(codigo, { familia, acto, identificador, funcion: codigo === acto.principal ? acto.tipo : 'equivalente' });
            }
        }
        for (const start of familia.actos) {
            const ancestry = new Set([start.id]);
            let current = start;
            while (current.antecedente && current.tipo !== 'pendiente') {
                if (ancestry.has(current.antecedente))
                    throw Error('La secuencia documental contiene un ciclo.');
                ancestry.add(current.antecedente);
                current = acts.get(current.antecedente);
            }
        }
    }
    return index;
}
export function publishedActCode(index, listed, codigo) {
    if (listed.has(codigo))
        return codigo;
    const acto = index.get(codigo)?.acto;
    if (!acto || acto.tipo === 'pendiente')
        return null;
    return acto.identificadores.find(i => listed.has(i.codigo))?.codigo ?? null;
}
export function coveredEquivalentCodes(index, listed) {
    return new Set([...index.keys()].filter(codigo => !listed.has(codigo) && publishedActCode(index, listed, codigo) !== null));
}
export function familySequence(index, listed, codigo) {
    const selected = index.get(codigo);
    if (!selected)
        return [];
    return selected.familia.actos.flatMap(acto => acto.identificadores.map(i => ({ ...i,
        funcion: i.codigo === acto.principal ? acto.tipo : 'equivalente', acto: acto.id, principal: i.codigo === acto.principal,
        publicado_como: publishedActCode(index, listed, i.codigo), vigencia: acto.vigencia, }))).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));
}
export function uniqueDocumentaryActs(items, identifier, index) {
    const unique = new Map();
    for (const item of items) {
        const codigo = identifier(item), membership = index.get(codigo);
        const id = membership?.acto.tipo === 'pendiente' ? codigo : membership?.acto.id ?? codigo;
        if (!unique.has(id) || membership?.acto.principal === codigo)
            unique.set(id, item);
    }
    return [...unique.values()];
}

export async function loadDocumentaryFamilies() {
 const response = await fetch(new URL('familias.json',import.meta.url),{cache:'no-cache'});
 if(!response.ok)throw Error('Registro público de familias no disponible.');
 return indexDocumentaryFamilies(await response.json());
}
