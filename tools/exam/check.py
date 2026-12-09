import json,glob,sys
sys.path.insert(0,'.')
from bank_a import A; from bank_b import B; from bank_c import C
pts={'p':{},'l':{}}
for f in glob.glob('/tmp/db/docs/*.json'):
    d=json.load(open(f)); sc='l' if d.get('serverId') else 'p'
    def walk(n):
        if isinstance(n,dict):
            if n.get('number'):
                pts[sc].setdefault(str(n['number']).rstrip('.'),[]).append((d['title'],(n.get('text') or '')+' '+' '.join(a.get('text','') for a in n.get('annotations') or [])))
            for v in n.get('children') or []: walk(v)
        elif isinstance(n,list):
            for x in n: walk(x)
    walk(d.get('children') or [])
allp={**pts['p']}; 
items=A+B+C; ids=set(); bad=0
for it in items:
    assert it['id'] not in ids, it['id']; ids.add(it['id'])
    for ref,has in it['rule']:
        hits=[t for t,x in pts[it['s']].get(ref,[]) if has.lower() in x.lower()]
        if not hits: print('ANCHOR FAIL',it['id'],ref,has); bad+=1
    for r in it['refs']:
        if r not in pts['p'] and r not in pts['l']: print('NO REF',it['id'],r); bad+=1
print(len(items),'items', sum(1 for i in items if i.get('flag')),'flagged', bad,'problems')
