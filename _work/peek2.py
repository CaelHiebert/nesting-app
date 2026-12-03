import sys,pandas as pd,collections
df=pd.read_excel(sys.argv[1],dtype=str,keep_default_na=False)
df.columns=['name','qty','ref','ops','cda','comp','ckg']
print(collections.Counter(df.ops).most_common())
print(df[df.name.str.strip()==''].shape, df[df.ref.str.strip()==''].shape)
print(df[~df.name.str.contains(r' X [\d.]+$')].name.tolist())
print(df[~df.comp.str.contains(r'^\[\d+\] .*\(KG/PZA [\d.]+\)$')].comp.tolist())
print(df[~df.comp.str.contains(r'MTS')].comp.tolist())
print(df.qty.tolist()[:5], df.ckg.tolist()[:5], df.ref.is_unique)
