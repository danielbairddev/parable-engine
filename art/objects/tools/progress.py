from pathlib import Path as P
import json
rows=json.load(open('list.json'))
done=[i for i,r in enumerate(rows) if P('out',r['name']+'.png').is_file()]
s=['# Object art','',str(len(done))+' of '+str(len(rows))+' PNGs saved. No imported art.','']
for j,label in enumerate(['Damage and breakage','Fire and spills','Containers and items','People and speech'],1):
 l=[e for e in rows if e['stage']==j]
 missing=[i for i,e in enumerate(l) if not P('out',e['name']+'.png').is_file()]
 s+=['- Stage '+str(j)+' — '+label+' • '+str(len(l)-len(missing))+'/'+str(len(l))+('. Next: '+l[missing[0]]['name'] if missing else '. Files complete.')]
s+=['','Work in order. See tools/ for pixel sources. Use the system Python with Pillow.','']
if P('tools/review.txt').exists():s+=P('tools/review.txt').read_text().splitlines()
P('PROGRESS.md').write_text('\n'.join(s)+'\n')
