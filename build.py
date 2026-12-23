"""Build the route and stop indexes from the SUMOB GTFS. No browser has to download the feed."""
import collections as col, csv, datetime as dt, io, json, os, re, shutil, subprocess, tempfile, time, urllib.request, zipfile
from pathlib import Path

out = Path('public/dados')
out.mkdir(exist_ok=True, parents=True)
url = 'https://s3.amazonaws.com/mobilibus-uploads/gtfs/GTFSBHTRANS.zip'

def write(name, data):
    (out / (name+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',',':')), encoding='utf8')

def seconds(hms):
    h,m,s=map(int,hms.split(':'))
    return h*3600 + m*60+s

def build(z):
    def rows(name):
        with z.open(name+'.txt') as f:
            yield from csv.DictReader(io.TextIOWrapper(f, encoding='utf-8-sig'))
    version = next(rows('feed_info'))['feed_version']
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).strftime('%Y%m%d')
    weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
    services = {r['service_id']:dict(start=r['start_date'],end=r['end_date'],days=''.join(r[d] for d in weekdays),exceptions={})
                for r in rows('calendar') if r['start_date']<=today<=r['end_date']}
    for r in rows('calendar_dates'):
        if r['service_id'] in services:
            services[r['service_id']]['exceptions'][r['date']]=int(r['exception_type'])
    timetable=col.defaultdict(lambda:col.defaultdict(lambda:col.defaultdict(list)))
    trips={}
    print('Versão GTFS',version,flush=True)
    lines = {}
    for r in rows('routes'):
        line = r['route_short_name'].strip().upper()
        assert re.fullmatch('[A-Z0-9]+',line)
        kind = {'BED000':'move','EFB12D':'sup'}.get(r['route_color'].upper(),'conv')
        lines[r['route_id']]=[line, re.sub(r'\s*/\s*',' / ',r['route_long_name'].strip()), kind]
    coords=col.defaultdict(list)
    for p in rows('shapes'):
        coords[p['shape_id']].append([int(p['shape_pt_sequence']),round(float(p['shape_pt_lat']),6),round(float(p['shape_pt_lon']),6),round(float(p['shape_dist_traveled'] or 0)*1000)])
    places={int(r['stop_id']):[r['stop_name'],round(float(r['stop_lat']),6),round(float(r['stop_lon']),6)] for r in rows('stops')}
    reps, counts={},col.Counter()
    for trip in rows('trips'):
        rid=trip['route_id']
        if trip['service_id'] not in services or rid not in lines:continue
        sub=trip['trip_short_name'].strip().lstrip('0') or '1'
        key=(lines[rid][0],sub,int(trip['direction_id'] or 0),trip['shape_id'])
        counts[key]+=1
        tid=trip['trip_id']
        trips[tid.encode()]=(key,trip['service_id'])
        score=abs(1000-int(tid[-4:])) if tid[-4:].isdigit() and not 'S' in tid[6:] else 9999
        if key not in reps or score < reps[key][0]:
            reps[key]=(score,tid,trip['trip_headsign'].strip(),re.sub('^PC[0-9]* - ','',trip['trip_direction_name']).strip())
    by_trip={r[1].encode():k for k,r in reps.items()}
    visits=col.defaultdict(list)
    with z.open('stop_times.txt') as f:
        header=next(f)
        assert header.startswith(b'trip_id,arrival_time,departure_time,stop_id,stop_sequence,stop_headsign')
        for raw in f:
            tid=raw.partition(b',')[0]
            if tid not in trips:continue
            key,service=trips[tid]
            _,at,depart,stop,sequence,_=raw.split(b',',5)
            if at or depart:
                t=seconds((depart or at).decode('ascii'))
                timetable[key][int(sequence),int(stop)][service].append(t//60)
            if tid not in by_trip:continue
            row=next(csv.reader([raw.decode()]))
            visits[by_trip[tid]].append((int(row[4]),int(row[3]),round(float(row[8] or 0)*1000),seconds(row[1] or row[2]),row[5].strip()))
    paths=col.defaultdict(list)
    index=col.defaultdict(set)
    for key,items in visits.items():
        code,sub,direction,shape=key
        items.sort()
        track=[r[1:] for r in sorted(coords[shape])]
        if len(track)<2:continue
        seq=[]
        for pos,sid,dist,sec,label in items:
            if sid not in places:continue
            index[sid].add(code)
            seq.append([sid,dist,(sec-items[0][3])%86400,label,pos])
        reliable=all(a[1]<=b[1] and a[2]<=b[2] for a,b in zip(seq,seq[1:]))
        schedule=[{s:sorted(set(mm)) for s,mm in timetable[key][item[4],item[0]].items()} for item in seq]
        paths[code].append(dict(k=sub,d=direction,reliable=reliable,schedule=schedule,to=reps[key][2],origin=reps[key][3],n=counts[key],path=track,stops=seq))
    for code,data in paths.items():
        data.sort(key=lambda p:(p['k']!='1',-p['n'],p['d']))
        times=[p.pop('schedule') for p in data]
        write('h-'+code,dict(version=version,services=services,times=times))
        write(code,data)
    assert len(paths)>250 and len(index)>7000
    write('linhas',dict(version=version,lines=[v for v in lines.values() if v[0] in paths],count=len(index)))
    write('pontos',[[sid,*places[sid],sorted(ls)] for sid,ls in sorted(index.items())])
    print('Linhas',len(paths),'pontos',len(index),'itinerários',len(visits),'linhas sem viagem', [v[0] for v in lines.values() if v[0] not in paths])

source=os.getenv('GTFS_ZIP')
if not source:
    source=Path(tempfile.gettempdir())/'bh_gtfs.zip'
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url,timeout=65) as req, open(source,'wb') as dest:
                shutil.copyfileobj(req,dest)
            if zipfile.is_zipfile(source): break
        except OSError:
            if attempt==2: raise
            time.sleep(2)
with zipfile.ZipFile(source) as z:
    build(z)
for src,dst in [('leaflet/dist/leaflet.js','leaflet.js'),('leaflet/dist/leaflet.css','leaflet.css'),('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2','manrope.woff2')]:
    shutil.copy(Path('node_modules')/src, Path('public')/dst)
Path('public/licencas.txt').write_text('\n\n'.join(lib+'\n'+(Path('node_modules')/lib/'LICENSE').read_text() for lib in ['lucide','leaflet','@fontsource-variable/manrope']))
subprocess.run(['node','assets.cjs'],check=True)
