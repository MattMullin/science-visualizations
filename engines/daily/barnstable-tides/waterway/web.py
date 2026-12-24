"""Build a shared, streamable map and clock from the two standalone viewers."""
import sys, re, hashlib, json, gzip
from pathlib import Path
dest=Path(sys.argv[1])
dest.mkdir(parents=True,exist_ok=True)
tiles=dest/'grid'
tiles.mkdir(exist_ok=True)
meta=json.loads(Path('tidal-survey.json').read_bytes())
keys=[]
for key,rec in meta['tiles'].items():
    step,x,y=map(int,key.split('-'))
    if not (step in (4,8) or (step==1 and x<4 and y<5)):continue
    keys.append(key)
    def original(subdir,sha):
        b=Path(subdir,key+'.gz').read_bytes()
        assert hashlib.sha256(b).hexdigest()==sha
        return gzip.decompress(b)
    raw=original('tiles',rec['sha256'])
    if key in meta['connection']['tiles']:
        raw+=original('wet',meta['connection']['tiles'][key])
    (tiles/(key+'.bin')).write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
def splice(s,start,end,replacement):
    i=s.index(start)
    return s[:i]+replacement+s[s.index(end,i):]
def deploy(source,filename,clock=False):
    s=Path(source).read_text('utf8')
    s=re.sub(r'<script type="application/octet-stream" id="embed-(?:(?:wet-)?[148]-\d+-\d+|flow\d+)">[^<]+</script>\s*','',s)
    s=splice(s," let bytes\n if(packaged('survey.json'))", " if(bytes.length!==n*3", """ const response=await fetch('grid/'+key+'.bin')
 if(!response.ok)throw Error('Map tile unavailable. Please reload.')
 const bytes=new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 const n=width*height
 const gate=bytes.length===n*4?bytes.subarray(n*3):null
 if(!!gate!==!!manifest.connection.tiles[key])throw Error('Invalid tide mask')
""")
    s=splice(s,' let step=span>', ' while(keys.length>42',""" let step=span>12288?8:4
 let keys=visibleKeys(step)
 if(span<=2850){
    const local=visibleKeys(1)
    if(local.length&&local.length<=42&&local.every(k=>nativeTiles.has(k))){step=1;keys=local}
 }
""")
    s=s.replace('step*=2;keys=visibleKeys(step)','step=Math.max(4,step*2);keys=visibleKeys(step)')
    s=s.replace('let manifest,views,heading=', 'const nativeTiles=new Set('+json.dumps([k for k in keys if k.startswith('1-')])+')\nlet manifest,views,heading=')
    s=s.replace('<head>','<head><meta property="og:image" content="https://mattmullin.space/daily/barnstable-tides/cover.jpg"><meta name="description" content="Explore the changing tide at Scorton Creek and Barnstable Harbor with NOAA predictions and airborne LiDAR.">',1)
    if not clock:
        s=s.replace('<title>Barnstable Harbor · Tides','<title>Barnstable Tides · Scorton Creek')
        s=s.replace('initial<0?6:initial','initial<0?9:initial')
        s=s.replace("v.ex=1;go(6,false)","v.ex=1;go(heading,false)")
        s=s.replace('This smaller edition uses 4 and 8 m overviews of the 1 m survey.', 'The Scorton Creek inlet includes the 1 m survey grid. Wider views use 4 and 8 m overviews.')
        s=s.replace('<div class="links">','''<div class="links"><a class="watch glass" aria-label="Watch 4K film" href="film.html"><svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" stroke="none" d="M5 2L18 10 5 18Z"/></svg><span>Watch 4K</span></a>''',1)
        s=s.replace('<h2>Barnstable tides</h2>','''<h2>Barnstable tides</h2><p><a href="clock.html">Open live tide clock ↗</a><a href="film.html">Watch 4K film ↗</a></p>''')
        s=s.replace('</style>',""" .watch{display:flex;gap:7px;align-items:center;justify-content:center;text-decoration:none;color:white;height:42px;font-weight:550;padding:0 15px}
 .watch svg{color:var(--aqua);width:15px;height:15px}
 .watch:hover{background:#184461}
 @media(max-width:740px){.watch{width:36px;height:38px;padding:0}.watch span{display:none}.brand{font-size:14px;gap:4px}.brand svg{width:17px}.links{gap:4px}}
 @media(max-width:380px){.brand svg{display:none}.brand{font-size:13px}#reach{width:115px}}
 @media(max-width:345px){.watch{display:none}}
 </style>""",1)
        frames=sorted(Path('run-dec2416').glob('*.gz'))
        assert len(frames)==289
        offsets=[0]
        with (dest/'replay.bin').open('wb') as f:
            for item in frames:
                f.write(item.read_bytes())
                offsets.append(f.tell())
        s=splice(s,"   const data=packaged('flow'+i)",'   const raw=await new Response',"""   const bundle=await (unpackFlow.bundle??=fetch('replay.bin').then(r=>{if(!r.ok)throw Error('Replay unavailable');return r.arrayBuffer()}))
   const offsets="""+json.dumps(offsets)+"""
   const bytes=new Uint8Array(bundle,offsets[i],offsets[i+1]-offsets[i])
""")
        s=s.replace(' const data=await unpackFlow(i)',""" let data
 try{data=await unpackFlow(i)}catch{
   unpackFlow.bundle=null;frames.clear()
   if(flowMode){$('stopFlow').click();status.hidden=false;status.textContent='Replay unavailable. Try again shortly.'}
   return
 }""")
        s=s.replace("go(7,false);renderFlowChart();selectFlow(60)","go(7,false);renderFlowChart();$('tag').textContent='Loading flow replay…';selectFlow(60)")
    else:
        s=s.replace('let step=span>12288?8:4','let step=heading===0?4:span>12288?8:4')
        s=s.replace('v.x=10240;v.y=portrait?', 'v.x=portrait?9300:10240;v.y=portrait?')
        s=s.replace('H()*.68','H()*(portrait?.63:.68)')
        s=s.replace('<head>','<head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',1)
        s=s.replace('</style>',"""#back{position:absolute;left:4vw;top:5vh;color:#fff;padding:.75em 1.2em;background:#062239af;border:1px solid #cfffff40;text-decoration:none;border-radius:2em}
        @media(min-width:800px){#back{opacity:0;transition:opacity .25s}body:hover #back,#back:focus{opacity:1}}
        @media(max-aspect-ratio:93/100){#clock{padding-top:3vh}#digits{font-size:2.7em}#date{font-size:.78em}#back{top:3vh;font-size:.87em}aside{bottom:3.5vh;font-size:clamp(10px,1.5vh,17px)}#height{font-size:3em}#next{margin-top:0}}
        </style>""")
        s=s.replace('<aside>','<a id="back" href="index.html">← Explore tides</a><aside>',1)
        s=s.replace('v.span=1710','v.span=Math.min(1710,1880*innerWidth/innerHeight)')
    assert 'id="embed-flow0"' not in s and 'id="embed-4-0-0"' not in s
    (dest/filename).write_bytes(s.encode())
    print(filename,len(s),len(keys))
deploy('../Barnstable Tides - Compact.html','index.html')
deploy('../Barnstable Desktop/Tides.html','clock.html',True)
film=Path('film.html').read_text('utf8')
(dest/'film.html').write_text(film,'utf8')
closeup=film.replace('barnstable-harbor-4k.mp4','scorton-creek-4k.mp4').replace('Barnstable Harbor - Full Tide Cycle','Scorton Creek - Barnstable Tides').replace('harbor-cover.jpg','cover.jpg')
closeup=closeup.replace('<a href="scorton.html">Scorton Creek close-up ↗</a>','<a href="film.html">Full harbor film ↗</a>').replace('Barnstable Harbor','Scorton Creek').replace('Cape Cod, Massachusetts','East Sandwich, Massachusetts')
(dest/'scorton.html').write_text(closeup,'utf8')
