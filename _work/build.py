import sys,re,os,json,statistics,collections
import pandas as pd
from fractions import Fraction
path=sys.argv[1]
df=pd.read_excel(path,dtype=str,keep_default_na=False)
df.columns=['name','qty','ref','ops','cda','comp','ckg']
MACH={'SIERRA CINTA','PENDULO','METALERA'}
an=[]
def A(t,r,p,d): an.append(dict(type=t,ref=r,part_no=p,detail=d))
def num(s):
    s=s.strip()
    if re.fullmatch(r'\d+(\.\d+)?',s): return float(s),False
    m=re.fullmatch(r'(?:(\d+)\s+)?(\d+)/(\d+)',s)
    if m: return float(int(m.group(1) or 0)+Fraction(int(m.group(2)),int(m.group(3)))),True
    return None,False
def clean(x):
    return int(x) if float(x)==int(float(x)) else float(x)
lines=[]
for i,r in df.iterrows():
    ref=r.ref.strip(); name=r['name']
    part,_,rest=name.partition(' / ')
    part=part.strip()
    m=re.search(r' X (\d+(?: \d+/\d+)?(?:\.\d+)?|\d+/\d+)\s*$',rest)
    length=None;prof=rest
    if m:
        length,frac=num(m.group(1)); prof=rest[:m.start()].strip()
        if frac: A('length_fraction',ref,part,f'length written as fraction "{m.group(1)}" -> {length}')
    else: A('length_unparsed',ref,part,f'cannot parse length from "{name}"')
    ops=[o.strip() for chunk in r.ops.split(',') for o in chunk.split(' / ') if o.strip()]
    machine=ops[0] if ops and ops[0] in MACH else None
    op2=[o for o in ops if o!=machine]
    if machine is None: A('no_cutting_machine',ref,part,f'operations: {r.ops}')
    cda=r.cda.strip() or None
    if cda is None: A('missing_cda',ref,part,'empty Codigo de Almacen')
    cm=re.match(r'\[(\w+)\]\s*(.*?)\s*\(KG/PZA\s*([\d.]+)\)\s*$',r.comp)
    code,sname,kgbar=cm.group(1),cm.group(2),float(cm.group(3))
    bm=re.search(r'([\d.]+)\s*MTS',sname); barm=float(bm.group(1))
    lines.append(dict(ref=ref,part_no=part,product_name=name,profile_desc=prof,length_in=length,qty=clean(r.qty),
      operations=ops,machine=machine,op2=op2,cda=cda,stock_code=code,stock_name=sname,bar_length_m=barm,
      kg_per_bar=kgbar,component_kg=float(r.ckg),theoretical_kg=None))
# stock items
st={}
for l in lines:
    s=st.setdefault(l['stock_code'],dict(names=set(),bars=set(),kgs=set()))
    s['names'].add(l['stock_name']);s['bars'].add(l['bar_length_m']);s['kgs'].add(l['kg_per_bar'])
kgm={}
for c,s in st.items():
    if len(s['names'])>1 or len(s['bars'])>1 or len(s['kgs'])>1:
        A('stock_code_inconsistent_attrs','',c,f'names={sorted(s["names"])} bars={sorted(s["bars"])} kg={sorted(s["kgs"])}')
    kgm[c]=list(s['kgs'])[0]/list(s['bars'])[0]
ratios=[]
for l in lines:
    if l['length_in'] is not None:
        l['theoretical_kg']=round(l['length_in']*0.0254*l['qty']*kgm[l['stock_code']],2)
        if l['theoretical_kg']>0:
            rt=l['component_kg']/l['theoretical_kg']; ratios.append(rt)
            if not .9<=rt<=1.15: A('component_kg_vs_theoretical',l['ref'],l['part_no'],f'ratio={rt:.3f} comp={l["component_kg"]} theo={l["theoretical_kg"]}')
        if l['length_in']*0.0254>l['bar_length_m']: A('piece_longer_than_bar',l['ref'],l['part_no'],f'{l["length_in"]} in = {l["length_in"]*.0254:.2f} m > bar {l["bar_length_m"]} m')
    if l['qty']<=0: A('nonpositive_qty',l['ref'],l['part_no'],str(l['qty']))
pc=collections.defaultdict(list)
for l in lines: pc[l['part_no']].append(l)
for p,ls in pc.items():
    if len(ls)>1: A('duplicate_part_no','|'.join(x['ref'] for x in ls),p,f'{len(ls)} rows: '+'; '.join(f'{x["ref"]} len={x["length_in"]} qty={x["qty"]} {x["stock_code"]}' for x in ls))
pd_codes=collections.defaultdict(set); cd_pd=collections.defaultdict(set)
for l in lines: pd_codes[l['profile_desc']].add(l['stock_code']); cd_pd[l['stock_code']].add(l['profile_desc'])
for d,cs in pd_codes.items():
    if len(cs)>1: A('same_profile_desc_multiple_stock_codes','',' ',f'"{d}" -> {sorted(cs)}')
for c,ds in cd_pd.items():
    if len(ds)>1: A('stock_code_multiple_profile_descs','',c,f'{c} ({sorted(st[c]["names"])[0]}) <- {sorted(ds)}')
# part-no count of refs by multiple components: none (no blank rows)
if df.ref.str.strip().eq('').any() or df.name.str.strip().eq('').any(): A('multi_component','','','blank continuation rows')
if not df.ref.is_unique: A('duplicate_ref','','','refs not unique')
items=[]
for c in sorted(st):
    ls=[l for l in lines if l['stock_code']==c]
    bar=ls[0]['bar_length_m']
    items.append(dict(code=c,name=ls[0]['stock_name'],bar_length_m=bar,bar_length_in=round(bar*39.3701,4),
      kg_per_bar=ls[0]['kg_per_bar'],kg_per_m=round(ls[0]['kg_per_bar']/bar,4),profile_descs=sorted(cd_pd[c]),
      machines=sorted({l['machine'] for l in ls if l['machine']}),line_count=len(ls),total_pieces=sum(l['qty'] for l in ls),
      total_length_in=round(sum(l['qty']*(l['length_in'] or 0) for l in ls),4),
      total_theoretical_kg=round(sum(l['theoretical_kg'] or 0 for l in ls),2)))
ms=[]
for n in sorted({l['machine'] for l in lines if l['machine']})+[None]:
    ls=[l for l in lines if l['machine']==n]
    ms.append(dict(name=n,line_count=len(ls),total_pieces=sum(l['qty'] for l in ls),stock_codes=sorted({l['stock_code'] for l in ls})))
out=dict(source_file=os.path.basename(path),row_count=len(lines),lines=lines,stock_items=items,machines=ms,anomalies=an)
os.makedirs('_work/data',exist_ok=True)
json.dump(out,open('_work/data/batch.json','w',encoding='utf-8'),ensure_ascii=False,indent=2)
# validate
d=json.load(open('_work/data/batch.json',encoding='utf-8'))
assert len(d['lines'])==257
for l in d['lines']:
    for k in ('length_in','qty','bar_length_m','kg_per_bar','component_kg','theoretical_kg'):
        assert isinstance(l[k],(int,float)),(l['ref'],k)
print('ok',len(d['lines']))
print('ratio median',statistics.median(ratios),min(ratios),max(ratios))
qs=sorted(ratios);print('p10,p90',qs[len(qs)//10],qs[len(qs)*9//10])
print(collections.Counter(a['type'] for a in an))
for m in ms: print(m['name'],m['line_count'],m['total_pieces'],len(m['stock_codes']))
for a in an:
    if a['type'] not in('stock_code_multiple_profile_descs',): print(a)
for a in an:
    if a['type']=='stock_code_multiple_profile_descs': print(a['detail'])
for it in sorted(items,key=lambda x:-x['line_count'])[:8]: print(it['code'],it['name'],it['bar_length_m'],it['line_count'],it['total_pieces'])
print(len(items),'items')
