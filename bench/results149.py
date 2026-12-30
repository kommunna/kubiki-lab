"""python3 bench/results149.py /path/to/data > bench/v149-results.json"""
import collections, json, math, statistics, sys
from pathlib import Path
root = Path(sys.argv[1])
versions = ('148','149')
dense = [(20,59),(90,166),(167,199)]
windows = {'1000':dense,'500':dense,'fire':[(1830,1864),(1865,1964),(1965,2099),(2100,2299)],'0':[(20,199)],'8':[(20,199)]}

def read(name):
    return json.loads((root/name).read_text())['rows']

def quantile(rows,q):
    return sorted(rows)[math.ceil(len(rows)*q/100)-1]

def rnd(n):
    return round(n,4)

def stats(x):
    if not x:
        return None
    d = dict(p50=rnd(statistics.median(x)),p95=rnd(quantile(x,95)),max=rnd(max(x)))
    if len(x)>=100:
        d['p99']=rnd(quantile(x,99))
    return d

def samples(rows):
    times=[x[1] for x in rows]
    return dict(**stats(times),n=len(rows),overBudget=sum(t>16.67 for t in times),worstStep=max(rows,key=lambda x:x[1])[0])

def timed(scene,v,feature='all'):
    trials = '012' if feature=='all' else 'ab'
    raw=[read(f'{v}-{scene}-time-{feature}-{i}.json') for i in trials]
    assert all(len(r)==(2380 if scene=='fire' else 200) for r in raw)
    return {f'{a}-{b}':dict(**samples([r for t in raw for r in t[a:b+1]]),
              runs=[samples(t[a:b+1]) for t in raw]) for a,b in windows[scene]}

def paired(scene):
    raw=[read(f'pair-{scene}-{r}.json') for r in range(3)]
    return {v:{f'{a}-{b}':dict(**samples([r for t in raw for r in t[i][a:b+1]]),
             runs=[samples(t[i][a:b+1]) for t in raw]) for a,b in windows[scene]} for i,v in enumerate(versions)}

def profile(scene,v):
    rows = read(f'{v}-{scene}-profile-all-trace.json')
    out = {}
    for a,b in windows[scene]:
        rr = [x[2] for x in rows[a:b+1]]
        counts = ('unique retests contactsActive sub promoted localSlices islands packedPairs small splits nfracture ndivide nreplace nrebuild '
                  'nwakeNearby ncutGeometry lazy full regions reroutes ntransfer nflood').split()
        def total(k):return sum(r.get(k,0) for r in rr)
        def extent(k):
            x=[r.get(k,0) for r in rr]
            return [min(x),max(x),x[-1]]
        timing=('search narrow packet pairs preparePositions projectPressure distributePressure prepareVelocities solveVelocity integrate '
                'flightSteps incomingSteps partition approaching promote compound contacts divide fracture bisect cutGeometry woodContact '
                'replace rebuild wakeNearby transferHeat step bounds geometry guard assign flood transfer').split()
        avg={k:rnd(total(k)/len(rr)) for k in timing}
        avg['narrow']=rnd((total('narrow')+total('tailPacket'))/len(rr))
        avg['outerSearch']=rnd((total('search')-total('narrow')-total('tailPacket'))/len(rr))
        avg['solver']=rnd(sum(total(k) for k in 'preparePositions projectPressure distributePressure prepareVelocities solveVelocity'.split())/len(rr))
        out[f'{a}-{b}']=dict(ranges={k:extent(k) for k in ['n','active','ash','cells','unique','retests','contactsActive']},
          totals={k:total(k) for k in counts},substeps=dict(collections.Counter(r['sub'] for r in rr)),
          causes={k:sum(r.get(k,1)>1 for r in rr) for k in ['flight','drive','incoming','refined']},
          bodyVisits=sum(sum(r['processed']) for r in rr),awakeVisits=sum(sum(r['moving']) for r in rr),
          slices=[[a+j,r.get('drive',1),r.get('incoming',1),r['flight'],r.get('refined',1),r['processed'],r['moving'],r.get('promoted',0)]
                  for j,r in enumerate(rr) if r['sub']>1],
          avgMs=avg,fullMinGrains=min((r['ash'] for r in rr if r.get('full')),default=None),
          shapes={i:{'vertices':r['vertices'],'parts':r['partsHistogram']} for i,_,r in rows[a:b+1] if 'vertices' in r})
    return out

def web(v,mode,rep):
    lines=(root/f'{v}-{mode}-{rep}.log').read_text().splitlines()
    assert lines[-1].startswith('DONE '+mode+' '),(v,mode,rep,lines[-1][:80])
    d=json.loads(lines[-1].split(' ',2)[2])
    assert d['fallback']==0 and d['sent']==d['applied'] and d['dropped']==0
    assert '[1280,720,1,' in ''.join(lines)
    data=[json.loads(line) for line in lines if line.startswith('{')]
    assert len(data)==(32 if 'probe' in mode else 60 if 'long' in mode else 6 if 'dense' in mode else 24),(v,mode,rep,len(data))
    if mode in ('00','10','01','11'):
        assert bool(d['sent'])==bool(int(mode[1])) and bool(d['calls'])==bool(int(mode[0]))
    return data

def browser(v,mode):
    raw=[web(v,mode,i) for i in range(3)]
    def report(b):
        fields=['dt','sim','main','draw','workerMs','wait','input','after']
        a={k:stats([r[k] for r in b if r[k]!=None]) for k in fields}
        return dict(n=len(b),fps=rnd(1000/a['dt']['p50']),**a)
    out={}
    for at in dict.fromkeys(r['at'] for r in raw[0]):
        g=[[r for r in b if r['at']==at] for b in raw]
        assert all([x['i'] for x in b]==list(range(at,at+len(b))) for b in g)
        out[at]=dict(**report(sum(g,[])),runs=[report(b) for b in g])
    return out

def checks():
    result={}
    for scene in ['1000','fire']:
        a,b=[read(f'{v}-{scene}-state.json') for v in versions]
        assert a==b and len(a)==(200 if scene=='1000' else 2380)
        result[scene]=len(a)
    for mode in ['00probe','00probecanvas']:
        a,b=[web(v,mode,0) for v in versions]
        assert a==b and len(set((x['i'],x['z']) for x in a))==32
        result[mode]=len(a)
    return result

def kernels():
    result={}
    for scene in ['1000','fire']:
        a=[json.loads(line) for line in (root/f'k{scene}.log').read_text().splitlines()]
        result[scene]={r['id']:dict(hits=r['hits'],calls=r['calls'],n=len(r['search']),search=stats(r['search']),partition=stats(r['islands'])) for r in a}
    result['release']={}
    for step in (167,171):
        lines=(root/f'k{step}.log').read_text().splitlines()
        result['release'][step]={r['id']:dict(hits=r['hits'],n=len(r['search']),search=stats(r['search'])) for r in map(json.loads,lines)}
    queries=read('queries.log')
    result['queries']={v:{k:stats([r[j] for r in queries if str(r[0])==v]) for j,k in enumerate(['wall','membership','wake'],1)} for v in versions}
    edge,rows=map(json.loads,(root/'cost.log').read_text().splitlines())
    rows=rows['rows']
    result['pressure']={'edge':edge['edge'],'allCalls':len(rows)}
    for k,g in [('routed',[z for z in rows if z[2]]),('all',rows)]:
        result['pressure'][k]=dict(n=len(g),local=sum(r[5] for r in g),fullMs=stats([r[3] for r in g]),adaptiveMs=stats([r[4] for r in g]))
    result['prototype']=[json.loads(line) for line in (root/'islands.log').read_text().splitlines()]
    result['naturalGC']={v:json.loads((root/f'gc-{v}.log').read_text().splitlines()[-1])['events'] for v in versions}
    result['forcedGC']=[json.loads(line) for line in (root/'test-physics149.log').read_text().splitlines() if line.startswith('{')]
    return result

def loops():
    d={}
    for v in versions:
        def done(name):
            return json.loads(next(l[5:] for l in (root/f'{name}{v}.log').read_text().splitlines() if l.startswith('DONE ')))
        r=done('loop')
        assert len(r['frames'])==16
        d[v]=dict(**r,snapshot=stats(r['times'][0]),capture=stats(r['times'][1]))
    return d

if __name__=='__main__':
    report=dict(physics={s:{v:timed(s,v) for v in versions} for s in windows},
       trace={s:{v:profile(s,v) for v in versions} for s in windows},
       isolated={str(i):{s:timed(s,'149',str(i)) for s in ['1000','fire']} for i in range(1,7)},
       browser={m:{v:browser(v,m) for v in versions} for m in ['00','10','01','11','00dense','00long']},
       paired={s:paired(s) for s in ['1000','fire']},
       verified=checks(),bench=kernels(),loop=loops())
    print(json.dumps(report,indent=1,ensure_ascii=False))
