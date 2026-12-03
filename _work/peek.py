import sys,pandas as pd
pd.set_option('display.width',250,'display.max_colwidth',80,'display.max_columns',20)
df=pd.read_excel(sys.argv[1],dtype=str)
print(df.columns.tolist(),len(df))
print(df.head(8).to_string())
print(df.isna().sum())
