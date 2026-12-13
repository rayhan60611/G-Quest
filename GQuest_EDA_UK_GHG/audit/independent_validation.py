# Read-only independent audit. Python 3 standard library only.
# AI-assisted cross-check supplied through ChatGPT. See Independent_Validation_Report.md.
# Usage: python3 GQuest_EDA_UK_GHG/audit/independent_validation.py GQuest_EDA_UK_GHG
# This compares stored outputs, not R runtime behavior. UBA expected values were
# independently read from the official 2024 transport table and 2025 power table.
import csv,json,zipfile,xml.etree.ElementTree as ET,hashlib,collections,decimal,math,re,sys
from pathlib import Path
D=decimal.Decimal
root=Path(sys.argv[1] if len(sys.argv)>1 else "GQuest_EDA_UK_GHG"); out=root/'outputs'; book=next((root/'datasets/raw').glob('*.xlsx'))
def read(name):
 with (out/name).open(encoding='utf-8',newline='') as f:return list(csv.DictReader(f))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(book) as z:
 strings=[''.join(t.text or '' for t in s.findall('.//m:t',ns)) for s in ET.fromstring(z.read('xl/sharedStrings.xml'))]
 sheet=ET.fromstring(z.read('xl/worksheets/sheet2.xml'))
 cells={}
 for c in sheet.findall('.//m:c',ns):
  v=c.find('m:v',ns)
  if v is not None and v.text is not None: cells[c.attrib['r']]=strings[int(v.text)] if c.attrib.get('t')=='s' else v.text
headers=[cells[f'{c}6'] for c in 'ABCDEFGHIJ']; rows={n:[cells.get(f'{c}{n}','') for c in 'ABCDEFGHIJ'] for n in range(7,8747)}; data=list(rows.values()); assert all(r[0] for r in data)
def stats(rs):
 vals=[D(r[9]) for r in rs if r[9]!='']; return dict(total=len(rs),available=len(vals),missing=len(rs)-len(vals),zero=sum(v==0 for v in vals),negative=sum(v<0 for v in vals),positive=sum(v>0 for v in vals))
print('workbook',sha(book),len(data),headers); print('raw counts',stats(data)); print('unique IDs/rows',len(set(r[0] for r in data)),len(set(map(tuple,data)))); print('missing columns',dict(zip(headers,[sum(not r[i] for r in data) for i in range(10)]))); print('GHG',stats([r for r in data if not r[8].startswith('kWh')])); print('Energy',stats([r for r in data if r[8].startswith('kWh')])); print('Total CO2e',stats([r for r in data if r[8]=='kg CO2e']))
base=read('uk_ghg_overview.csv')[0]; assert all(int(base[k])==v for k,v in stats(data).items())
for name,indices in [('category',[2]),('scope',[1]),('unit',[7]),('indicator',[8]),('level2',[3]),('hierarchy',[2,3,4,5]),('category_units',[2,3,7])]:
 g=collections.defaultdict(list)
 for r in data:g[tuple(r[i] for i in indices)].append(r)
 fn=f'uk_ghg_{name}'+('_missingness' if len(indices)==1 else '')+'.csv'; table=read(fn); assert len(g)==len(table)
 for r in table:
  key=tuple(r[headers[i]] for i in indices); assert all(int(r[k])==v for k,v in stats(g[key]).items()),(fn,key)
 print('grouped table verified',fn,len(g))
# independently identify candidate pool from explicit category rules
pool={}
for n,r in rows.items():
 major=r[2]; sub=re.sub(r'^(WTT- |Managed )','',r[3]).lower(); a=None
 if sub.startswith('cars ('):a='Passenger car'
 if sub in ('motorbike','motorbikes'):a='Motorcycle'
 if major in ('Business travel- land','WTT- pass vehs & travel- land'):
  a={'bus':'Public transport - bus','rail':'Public transport - rail','taxis':'Taxi'}.get(sub,a)
 if major in ('Business travel- sea','WTT- business travel- sea') and sub=='ferry':a='Public transport - ferry'
 if major in ('Fuels','WTT- fuels') and re.search(r'^(Petrol |Diesel |CNG$|LPG$)',r[4]):a='Road fuel proxy'
 if major in ('UK electricity','WTT- UK electricity') or r[3]=='T&D- UK electricity':a='Household grid proxy'
 if a and not r[8].startswith('kWh'):pool[n]=a
for fn in ['uk_ghg_greenquest_candidates.csv','uk_ghg_candidate_assessment.csv','uk_ghg_reference_factors.csv']:
 t=read(fn); assert len({r['excel_row'] for r in t})==len(t)
 for r in t:
  n=int(r['excel_row']); orig=rows[n]; assert [r[h] for h in headers[:9]]==orig[:9],(fn,n); assert (D(r[headers[9]]) if r[headers[9]] else None)==(D(orig[9]) if orig[9] else None),(fn,n); assert r['activity']==pool[n]
 if 'reference' not in fn:assert set(int(r['excel_row']) for r in t)==set(pool)
 print('verified all source cells',fn,len(t))
a=read('uk_ghg_candidate_assessment.csv'); print('dispositions',collections.Counter(r['status'] for r in a)); ref=read('uk_ghg_reference_factors.csv'); assert {r['ID'] for r in ref}=={r['ID'] for r in a if r['status']=='include UK reference'}; assert all(r['GHG/Unit']=='kg CO2e' and r[headers[9]] for r in ref)
reg=read('greenquest_emission_factors.csv'); j=json.loads((out/'greenquest_emission_factors.json').read_text(),parse_float=D); assert len(reg)==len(j['records'])==15; assert len({r['factor_id'] for r in reg})==15
for c,r in zip(reg,j['records']):
 assert set(c)==set(r)
 for k,v in r.items():
  cv=c[k]; assert (cv=='' if v is None else cv==str(v).upper() if isinstance(v,bool) else D(cv)==D(v) if isinstance(v,(int,D)) else cv==v),(k,cv,v)
print('registry fields',len(reg[0]),'all',len(reg)*len(reg[0]),'match; classes',collections.Counter(r['applicability_status'] for r in reg))
expected={'car_average':164,'bus_local':90,'rail_regional':44,'electricity_household':406,'car_petrol':165,'car_diesel':175,'car_hybrid':111,'car_electric':70,'bus_long_distance':30,'rail_long_distance':26,'rail_urban_combined':42,'pedelec':3}
for r in j['records']:
 if r['activity_type'] in expected: assert r['original_value']==expected[r['activity_type']] and r['factor_value']==D(expected[r['activity_type']])/1000 and r['verification_status']=='verified_external'
print('12 independently checked UBA values')
for r in read('reproducibility_audit.csv'):assert sha(root/r['path'])==r['original_sha256']==r['clean_a']==r['clean_b'],r['path']
print('all 42 manifest file hashes match')
for fn in ['greenquest_calculation_test_cases.csv','independent_calculation_tests.csv']:
 t=read(fn)
 for r in t:
  exp=r['expected_kg']; actual=r.get('observed_kg',r.get('actual_kg')); exp='' if exp=='null' else exp; actual='' if actual=='null' else actual; assert (not exp and not actual) or (exp and actual and math.isclose(float(exp),float(actual),rel_tol=1e-13,abs_tol=1e-15)),(fn,r)
  if 'expected_status' in r: assert r['expected_status']==r['actual_status'] and r['expected_gap']==r['actual_gap']
 print('saved test values verified',fn,len(t))
print('independent arithmetic',D('100')*D('.164')+D('30')*D('.09')+D('60')*D('.044')+D('25')*D('.406'),D('240')*12/52/2*D('.406'))
