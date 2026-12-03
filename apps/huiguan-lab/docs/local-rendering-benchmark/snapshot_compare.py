"""Deterministic JSON snapshot replay; no network or game data."""
import json, math
from pathlib import Path

def replay(centers):
    totals = [0, 0]
    remote = [0, 0]
    previous = [set() for _ in centers]
    for n in range(1, 301):
        rows = [[f'{i:016x}', round(x + math.cos(n*.08+i)*.8, 3), round(z + math.sin(n*.08+i)*.8, 3), round((n*.08+i)%6.28, 2), 'walk'] for i,(x,z) in enumerate(centers)]
        full = n % 20 == 0
        for i, (_, x, z, _, _) in enumerate(rows):
            near = {j for j,(_,a,b,_,_) in enumerate(rows) if (a-x)**2+(b-z)**2 <= 8**2}
            selected = rows if full or n % 5 == 0 else [rows[j] for j in sorted(near)]
            for k,p in enumerate((rows, selected)):
                totals[k] += len(json.dumps({'t':'s','seq':n,'time':12345+n/10,'full':full,'p':p},separators=(',',':')).encode())
            assert all(rows[j] in selected for j in near | (near - previous[i]))
            remote[0] += len(near)-1
            remote[1] += sum(row in selected for j,row in enumerate(rows) if j in near and j != i)
            previous[i] = near
    assert remote[0] == remote[1]
    return {'players':len(centers), 'baseline_mbps_json':round(totals[0]*8/30e6,3), 'tiered_mbps_json':round(totals[1]*8/30e6,3), 'saved_pct':round((1-totals[1]/totals[0])*100,1), 'near_deliveries':remote[1]}

cases = {'10_clustered':[(i%5,i//5) for i in range(10)], '30_clustered':[(i%6,i//6) for i in range(30)], '30_spread_same_room':[(i%6*5,i//6*5) for i in range(30)], '30_three_rooms_of_10':[ (i%5,i//5) for i in range(10)]}
results = {k: replay(v) for k,v in cases.items()}
r = results['30_three_rooms_of_10']
r.update(players=30, baseline_mbps_json=round(r['baseline_mbps_json']*3,3), tiered_mbps_json=round(r['tiered_mbps_json']*3,3), near_deliveries=r['near_deliveries']*3)
text=json.dumps(results,indent=2)
Path(__file__).with_name('snapshot-compare-results.json').write_text(text,encoding='utf-8')
print(text)
