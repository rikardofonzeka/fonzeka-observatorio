"""Integra únicamente la proyección pública de expedientes autorizados."""
import argparse
import json
from hashlib import sha256
import re
from pathlib import Path
try:
    from .publico_v2 import CARD, card, detail, fields, require, public_files
except ImportError:
    from publico_v2 import CARD, card, detail, fields, require, public_files

def integrate(root, queue):
    fields({key: value for key, value in queue.items() if key != 'retiros'}, {'schema', 'items', 'blocked'})
    withdrawals = queue.get('retiros', [])
    require(isinstance(withdrawals, list), 'Lista de retiros inválida')
    require(queue['schema'] == 2 and isinstance(queue['items'], list) and isinstance(queue['blocked'], list), 'Cola inválida')
    folder = root / 'publicaciones/dof'
    path = folder / 'catalogo.json'
    public_files(root)
    catalog = json.loads(path.read_text(encoding='utf-8'))
    by_code = {row['codigo_dof']: row for row in catalog['expedientes']}
    removed = set()
    for withdrawal in withdrawals:
        fields(withdrawal, {'codigo_dof', 'fecha_dof', 'huella_proyeccion'})
        code, date, expected = (withdrawal[key] for key in ('codigo_dof', 'fecha_dof', 'huella_proyeccion'))
        require(isinstance(code, str) and re.fullmatch(r'[0-9]{7}', code), 'Identidad de retiro inválida')
        require(isinstance(date, str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', date), 'Fecha de retiro inválida')
        require(isinstance(expected, str) and re.fullmatch(r'[a-f0-9]{64}', expected), 'Huella de retiro inválida')
        require(code not in removed, 'Retiro repetido en la cola')
        removed.add(code)
        if code not in by_code:
            continue
        record = by_code[code]
        document = json.loads((folder / ('expediente-' + code + '.json')).read_text(encoding='utf-8'))
        detail(document, record)
        canonical = json.dumps(document, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
        require(record['fecha_dof'] == date and sha256(canonical).hexdigest() == expected,
                'No se retira una publicación de fecha o huella distinta')
    pending, seen = {}, set()
    for document in queue['items']:
        require(isinstance(document, dict) and CARD.issubset(document), 'Expediente incompleto')
        record = card({key: document[key] for key in CARD})
        detail(document, record)
        code = record['codigo_dof']
        require(code not in seen, 'Código repetido en la cola')
        seen.add(code)
        if code in by_code or code in removed:
            continue
        require(not (folder / ('expediente-' + code + '.json')).exists(), 'Archivo público huérfano; revisar antes de integrar')
        pending[code] = (record, document)
    removed_public = removed.intersection(by_code)
    if removed_public:
        catalog['expedientes'] = [row for row in catalog['expedientes'] if row['codigo_dof'] not in removed_public]
        for code in removed_public:
            (folder / ('expediente-' + code + '.json')).unlink()
    for code, (record, document) in pending.items():
        (folder / ('expediente-' + code + '.json')).write_text(json.dumps(document, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
        catalog['expedientes'].append(record)
    if pending or removed_public:
        catalog['expedientes'].sort(key=lambda row: (row['fecha_dof'], row['codigo_dof']), reverse=True)
        path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    public_files(root)
    if removed_public:
        print('Retiros editoriales aplicados: ' + ', '.join(sorted(removed_public)))
    return len(pending)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('queue', type=Path)
    args = parser.parse_args()
    data = json.loads(args.queue.read_text(encoding='utf-8'))
    print(f'Expedientes históricos nuevos: {integrate(Path("."), data)}; comprobaciones pendientes: {len(data["blocked"])}')
