#!/usr/bin/env python3
"""牛巴士本地合同桥：同一进程提供网页 HTTP 与 DSH MCP stdio。仅使用 Python 标准库。

网页端能力：
  POST /extract  上传合同文件（doc/docx/pdf/rtf/txt），本机抽文本 + 规则识别，返回待确认字段
  POST /request  仅提交文本，交由 DSH 深度识别
  GET  /result   轮询 DSH 识别结果
文件只在本机解析，不联网、不上传。
"""
import base64, json, re, subprocess, sys, tempfile, threading, time, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT=Path(__file__).resolve().parent
STORE=ROOT/'.niubashi-contract.json'
LOCK=threading.Lock()
MAX_BYTES=20*1024*1024

# ---------------------------------------------------------------- 文档抽文本

def _run(cmd):
    try:
        r=subprocess.run(cmd,capture_output=True,timeout=60)
        return r.stdout if r.returncode==0 else b''
    except Exception:
        return b''

def _pdf_text(path):
    js=('ObjC.import("Quartz");var u=$.NSURL.fileURLWithPath(%s);'
        'var d=$.PDFDocument.alloc.initWithURL(u);d?d.string.js:"__EMPTY__"')%json.dumps(str(path))
    out=_run(['osascript','-l','JavaScript','-e',js]).decode('utf-8','replace').strip()
    return '' if out=='__EMPTY__' else out

def _docx_text(path):
    import zipfile
    try:
        with zipfile.ZipFile(path) as z:
            xml=z.read('word/document.xml').decode('utf-8','replace')
    except Exception:
        return ''
    xml=re.sub(r'</w:p>','\n',xml)
    xml=re.sub(r'<w:tab[^>]*/>','\t',xml)
    xml=re.sub(r'<w:br[^>]*/>','\n',xml)
    return re.sub(r'<[^>]+>','',xml)

def extract_text(name, blob):
    """把上传的合同文件转成纯文本。返回 (text, kind)。"""
    ext=Path(name or 'upload.txt').suffix.lower()
    tmpdir=Path(tempfile.mkdtemp(prefix='nb-contract-'))
    tmp=tmpdir/('upload'+(ext or '.txt'))
    tmp.write_bytes(blob)
    try:
        if ext in ('.txt','.md','.csv',''):
            for enc in ('utf-8-sig','utf-8','gb18030','utf-16'):
                try: return tmp.read_text(enc), 'text'
                except Exception: pass
            return blob.decode('utf-8','replace'), 'text'
        if ext=='.pdf':
            return _pdf_text(tmp), 'pdf'
        if ext in ('.docx','.doc','.rtf','.rtf','.html','.htm','.odt','.wps'):
            txt=_run(['textutil','-convert','txt','-stdout',str(tmp)]).decode('utf-8','replace')
            if txt.strip(): return txt, ext.lstrip('.')
            if ext=='.docx':
                txt=_docx_text(tmp)
                if txt.strip(): return txt, 'docx'
            return '', ext.lstrip('.')
        # 未知后缀：先按 docx 试，再按纯文本试
        txt=_docx_text(tmp)
        if txt.strip(): return txt, 'docx'
        return blob.decode('utf-8','replace'), 'text'
    finally:
        try:
            for p in tmpdir.iterdir(): p.unlink()
            tmpdir.rmdir()
        except Exception: pass

# ---------------------------------------------------------------- 规则识别

NUM=r'(\d+(?:\.\d+)?)'
PART_MAP={'净肉':'s1price','排骨':'s2price','碎腩':'s3price','尾碎':None}

def _f(v):
    try:
        n=float(str(v).replace(',',''))
        return n if n>=0 else None
    except Exception:
        return None

def _to_kg(v, unit):
    """重量换算：1 斤 = 0.5 公斤。"""
    n=_f(v)
    if n is None: return None
    return round(n/2,2) if unit in ('斤',) else round(n,2)

def _per_kg(v, unit):
    """单价换算：43 元/斤 = 86 元/公斤（乘 2，不是除 2）。"""
    n=_f(v)
    if n is None: return None
    return round(n*2,2) if unit in ('斤',) else round(n,2)

CUT_WORDS=('净肉','排骨','碎腩','尾碎','分割','胴体')

# ---------------------------------------------------------------- 行业口径校验
_INDUSTRY=None
def industry():
    """读同目录 industry.json；读不到就退回空表，识别照常进行。"""
    global _INDUSTRY
    if _INDUSTRY is None:
        try:
            _INDUSTRY=json.loads((ROOT/'industry.json').read_text(encoding='utf-8'))
        except Exception:
            _INDUSTRY={}
    return _INDUSTRY

def industry_checks(fields):
    """把识别值与行业区间比对，超区间只提示、不修改。"""
    out=[]
    for f in industry().get('fields',[]):
        k=f.get('key')
        if k not in fields: continue
        lo,hi=f.get('range',[None,None])
        try: v=float(fields[k])
        except Exception: continue
        if lo is None: continue
        ok=lo<=v<=hi
        out.append({'key':k,'label':f.get('label',k),'value':v,
                    'range':[lo,hi],'unit':f.get('unit',''),'ok':ok,'note':f.get('note','')})
    return out

def parse_contract(text):
    """保守规则识别：只在关键词紧邻数值时取数，取不到就不填。"""
    fields,evidence={},{}
    # PDF/Word 常把一句话断成多行，先压成单行再匹配，避免跨行失配
    t=re.sub(r'\s+',' ',text or '')

    def put(key,val,quote):
        if val is None: return
        if key in fields: return
        fields[key]=val; evidence[key]=quote.strip()[:120]

    # 头均活重（合同多写“不得低于 X 斤”）
    m=re.search(r'(?:单头|头均|每头|平均)[^0-9。；]{0,14}?活牛?[^0-9。；]{0,8}?(?:均)?重[^0-9。；]{0,10}?'+NUM+r'\s*(斤|公斤|kg|千克)',t)
    if not m:
        m=re.search(r'均重[^0-9。；]{0,10}?'+NUM+r'\s*(斤|公斤|kg|千克)',t)
    if m: put('liveWt',_to_kg(m.group(1),m.group(2)),m.group(0))

    # 采购头数
    m=re.search(r'(?:采购|收购|供应)[^0-9。；]{0,10}?(\d{1,5})\s*头',t)
    if m: put('heads',_f(m.group(1)),m.group(0))

    # 活牛单价（必须是活牛口径；"活牛…按净肉 43 元/斤"属于分割价，要排除）
    m=re.search(r'活牛(?:收购)?[^0-9。；]{0,12}?'+NUM+r'\s*元\s*/\s*(斤|公斤|kg|千克)',t)
    if m and not any(w in m.group(0) for w in CUT_WORDS):
        put('livePrice',_per_kg(m.group(1),m.group(2)),m.group(0))
    if 'livePrice' not in fields:
        # 兜底："采购肉牛 20 头…单价 26.5 元/公斤"，要求前文出现过活牛/肉牛且不是分割价
        m=re.search(r'(?:单价|价格|单价为)[^0-9。；]{0,6}?'+NUM+r'\s*元\s*/\s*(斤|公斤|kg|千克)',t)
        if m:
            head=t[max(0,m.start()-40):m.start()]
            if re.search(r'活牛|肉牛|毛牛|牛只',head) and not any(w in head for w in CUT_WORDS):
                put('livePrice',_per_kg(m.group(1),m.group(2)),m.group(0))

    # 到场活牛售价
    m=re.search(r'(?:到场|活牛)售价[^0-9。；]{0,10}?'+NUM+r'\s*元\s*/\s*(斤|公斤|kg|千克)',t)
    if m and not any(w in m.group(0) for w in CUT_WORDS):
        put('gatePrice',_per_kg(m.group(1),m.group(2)),m.group(0))

    # 分割部位单价：净肉→高端、排骨→中端、碎腩→普通（元/斤 × 2 = 元/公斤）
    for part,key in PART_MAP.items():
        m=re.search(part+r'\s*[^0-9。；]{0,8}?'+NUM+r'\s*元\s*/\s*(斤|公斤|kg|千克)',t)
        if m and key:
            put(key,_per_kg(m.group(1),m.group(2)),m.group(0))

    # 副产品不计价：合同写明"牛皮/牛骨/牛头尾蹄鞭油板筋/整套内脏 不计价"→ 这些收入按 0 计
    no_charge=None
    for m in re.finditer(r'不(?:另|另行)?计价|无偿|归甲方所有',t):
        a=max(t.rfind('。',0,m.start()),t.rfind('；',0,m.start()))+1
        cands=[x for x in (t.find('。',m.start()),t.find('；',m.start())) if x>=0]
        b=min(cands) if cands else -1
        seg=t[a:(len(t) if b<0 else b)]
        if re.search(r'牛皮|牛骨|牛头|牛尾|牛蹄|牛鞭|牛油|板筋|内脏|下水',seg):
            no_charge=seg.strip()[:120]
            break
    if no_charge:
        for k in ('hidePrice','bonePrice','offalSetPrice'):
            put(k,0,no_charge)

    # 运费承担方：不直接填 0 —— 谁承担取决于你在合同里是哪一方（由网页按身份决定）
    freight_borne_by=None
    m=re.search(r'(?:运费|运输费|运输过程中[^。；]{0,20}费用)[^。；]{0,60}?由\s*(乙方|供方|卖方|甲方|购方|买方)\s*承担',t)
    if m:
        freight_borne_by='seller' if m.group(1) in ('乙方','供方','卖方') else 'buyer'
        freight_evidence=m.group(0)
    else:
        m=re.search(r'运费[^。；]{0,20}?(?:包含在|已含|不再另计)',t)
        if m:
            freight_borne_by='seller'
            freight_evidence=m.group(0)

    # 屠宰率 / 净肉率 / 分割损耗
    m=re.search(r'屠宰率[^0-9。；]{0,8}?'+NUM+r'\s*%',t)
    if m: put('dressRate',_f(m.group(1)),m.group(0))
    m=re.search(r'净肉率[^0-9。；]{0,8}?'+NUM+r'\s*%',t)
    if m: put('meatRate',_f(m.group(1)),m.group(0))
    m=re.search(r'(?:分割|排酸)?损耗率?[^0-9。；]{0,8}?'+NUM+r'\s*%',t)
    if m: put('cutLoss',_f(m.group(1)),m.group(0))

    # 固定费用
    for key,pat in (('slaughterFee',r'(?:代宰费|屠宰费|屠宰加工费)'),
                    ('chillFee',r'排酸费'),('cutPack',r'分割包装费'),
                    ('unloadFee',r'(?:卸车费|过磅费)'),('agentFee',r'中介费')):
        m=re.search(pat+r'[^0-9。；]{0,10}?'+NUM+r'\s*元',t)
        if m: put(key,_f(m.group(1)),m.group(0))

    # 冷链
    m=re.search(r'冷链[^0-9。；]{0,12}?'+NUM+r'\s*元\s*/\s*(斤|公斤|kg|千克)',t)
    if m: put('coldFreight',_per_kg(m.group(1),m.group(2)),m.group(0))

    # 账期天数
    m=re.search(r'(\d{1,3})\s*(?:个)?(?:自然日|天|日)内[^。；]{0,10}(?:付|结算|回款)',t)
    if not m:
        m=re.search(r'账期[^0-9。；]{0,6}?(\d{1,3})\s*(?:个)?(?:自然日|天|日)',t)
    if not m:
        m=re.search(r'(\d{1,3})\s*(?:个)?(?:自然日|天)\s*(?:账期|结算期|付款期)',t)
    if m: put('finDays',_f(m.group(1)),m.group(0))

    # ---------------------------------------------------------- 提示与风险
    risks=[]
    for m in re.finditer(r'[^。；]{0,30}?(?:逾期|违约)[^。；]{0,40}?'+NUM+r'\s*%[^。；]{0,30}',t):
        risks.append(re.sub(r'\s+',' ',m.group(0)).strip()[:90])
    m=re.search(r'([^。；]{0,20}(?:牛皮|牛骨|牛头|牛尾|牛蹄|牛鞭|牛油|板筋)[^。；]{0,40}不计价)',t)
    if m: risks.append(re.sub(r'\s+',' ',m.group(1)).strip()[:90])
    if re.search(r'注水|药物残留|药残',t):
        risks.append('存在注水/药残等隐蔽质量条款，需关注验收与索赔责任')
    m=re.search(r'补贴[^0-9。；]{0,6}?'+NUM+r'\s*元\s*/\s*头',t)
    subsidy=_f(m.group(1)) if m else None
    if subsidy: risks.append('合同另计补贴 %g 元/头，已按“其他副产品收入”计入' % subsidy)

    if subsidy: put('otherBy',subsidy,'补贴 %g 元/头' % subsidy)

    notes=[]
    if fields:
        notes.append('本机规则已识别 %d 个字段，请逐行核对后确认。' % len(fields))
    else:
        notes.append('本机规则没有识别到明确数值。')
    if no_charge:
        notes.append('合同约定牛皮/牛骨/下水等不计价，已按 0 计入；若你另行销售这部分，请手动填回。')
    if 's1price' in fields:
        notes.append('部位单价已按“净肉→高端 / 排骨→中端 / 碎腩→普通”映射，若与你的分档习惯不同请手动调整。')
    notes.append('未列出的字段保持原值，不会修改。')

    checks=industry_checks(fields)
    bad=[c for c in checks if not c['ok']]
    if bad:
        notes.append('以下数值超出行业常见区间，请人工核对：'
                     + '、'.join('%s %g%s（常见 %g–%g）' % (c['label'],c['value'],c['unit'],c['range'][0],c['range'][1]) for c in bad))

    return {'fields':fields,'evidence':evidence,'summary':' '.join(notes),
            'risks':risks[:6],'text':text,'checks':checks,
            'freightBorneBy':freight_borne_by,
            'freightEvidence':(freight_evidence if freight_borne_by else '')}

# ---------------------------------------------------------------- MCP

def tool_reply(req_id,obj,is_error=False):
    return {'jsonrpc':'2.0','id':req_id,'result':{'content':[{'type':'text','text':json.dumps(obj,ensure_ascii=False)}],'isError':is_error}}

TOOLS=[
 {'name':'get_contract','description':'读取牛巴士网页最新提交的合同。用户说“分析牛巴士合同”时调用；只提取合同明确写明的数值，不得猜测。','inputSchema':{'type':'object','properties':{},'additionalProperties':False}},
 {'name':'submit_contract','description':'提交牛巴士合同识别结果。fields 只能包含合同明确字段，百分数填数值（3% 填 3）；evidence 给每个字段附合同原文。提交后用户会在网页确认。','inputSchema':{'type':'object','required':['requestId','fields'],'properties':{
   'requestId':{'type':'string'},'fields':{'type':'object','additionalProperties':{'type':'number','minimum':0}},
   'evidence':{'type':'object','additionalProperties':{'type':'string'}},'summary':{'type':'string'},'risks':{'type':'array','items':{'type':'string'}}
 },'additionalProperties':False}}
]

def read_store():
    try: return json.loads(STORE.read_text('utf-8'))
    except Exception: return {'requests':{}}

def write_store(data):
    STORE.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
    try: STORE.chmod(0o600)
    except Exception: pass

def handle_tool(name,args):
    if name=='get_contract':
        with LOCK:
            data=read_store(); pending=[r for r in data['requests'].values() if not r.get('result')]
            if not pending: return {'found':False,'message':'没有等待识别的牛巴士合同。'}
            r=max(pending,key=lambda x:x['created']); return {'found':True,'requestId':r['id'],'text':r['text']}
    if name=='submit_contract':
        with LOCK:
            data=read_store(); r=data['requests'].get(args.get('requestId',''))
            if not r: return {'ok':False,'error':'requestId 不存在，请重新调用 get_contract。'}
            r['result']={k:args.get(k) for k in ('fields','evidence','summary','risks') if k in args}; write_store(data)
            return {'ok':True,'message':'识别结果已送回牛巴士，请提醒用户在网页核对并确认填入。'}
    return {'error':'未知工具'}

def mcp_loop():
    for line in sys.stdin:
        req=None
        try:
            req=json.loads(line); method=req.get('method'); req_id=req.get('id')
            if req_id is None: continue
            if method=='initialize': result={'protocolVersion':'2024-11-05','capabilities':{'tools':{}},'serverInfo':{'name':'niubashi-contract','version':'1.1.0'}}
            elif method=='tools/list': result={'tools':TOOLS}
            elif method=='tools/call':
                p=req.get('params',{}); response=tool_reply(req_id,handle_tool(p.get('name'),p.get('arguments') or {})); print(json.dumps(response,ensure_ascii=False),flush=True); continue
            elif method=='ping': result={}
            else:
                print(json.dumps({'jsonrpc':'2.0','id':req_id,'error':{'code':-32601,'message':'Method not found'}}),flush=True); continue
            print(json.dumps({'jsonrpc':'2.0','id':req_id,'result':result},ensure_ascii=False),flush=True)
        except Exception as e:
            req_id=req.get('id') if isinstance(req,dict) else None
            if req_id is not None:
                try: print(json.dumps(tool_reply(req_id,{'error':str(e)},True),ensure_ascii=False),flush=True)
                except Exception: pass

# ---------------------------------------------------------------- HTTP

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def cors(self):
        self.send_header('Access-Control-Allow-Origin','*'); self.send_header('Access-Control-Allow-Headers','Content-Type'); self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS'); self.send_header('Access-Control-Allow-Private-Network','true'); self.send_header('Cache-Control','no-store')
    def send(self,obj,status=200):
        body=json.dumps(obj,ensure_ascii=False).encode(); self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Content-Length',str(len(body))); self.cors(); self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self): self.send_response(204); self.cors(); self.end_headers()
    def do_GET(self):
        path=urlparse(self.path).path
        if path=='/status': return self.send({'ok':True,'version':'1.1.0','extract':True})
        if path=='/result':
            rid=parse_qs(urlparse(self.path).query).get('requestId',[''])[0]
            with LOCK: r=read_store()['requests'].get(rid)
            return self.send({'result':r.get('result') if r else None})
        self.send({'error':'not found'},404)
    def _body(self):
        length=int(self.headers.get('Content-Length','0'))
        if length<=0: raise ValueError('空请求')
        if length>MAX_BYTES: raise MemoryError('文件过大')
        return self.rfile.read(length)
    def do_POST(self):
        path=urlparse(self.path).path
        try:
            if path=='/extract':
                payload=json.loads(self._body())
                name=str(payload.get('filename') or 'upload.txt')
                blob=base64.b64decode(payload.get('data') or '')
                if not blob: return self.send({'error':'文件为空'},400)
                text,kind=extract_text(name,blob)
                text=(text or '').replace('\r\n','\n').strip()
                if len(text)<10: return self.send({'error':'没能从这个文件里读出文字（可能是扫描件图片）。请改用 Word 或直接粘贴文本。','kind':kind},200)
                out=parse_contract(text)
                out.update({'ok':True,'filename':name,'kind':kind,'chars':len(text),'text':text[:200000]})
                return self.send(out)
            if path=='/request':
                payload=json.loads(self._body())
                text=(payload.get('text') or '').strip()
                if not text: return self.send({'error':'合同为空'},400)
                rid=str(uuid.uuid4())
                with LOCK:
                    data=read_store(); data['requests'][rid]={'id':rid,'text':text,'created':time.time(),'result':None}; write_store(data)
                return self.send({'requestId':rid})
            return self.send({'error':'not found'},404)
        except MemoryError:
            self.send({'error':'文件超过 20MB，请先另存或压缩。'},413)
        except Exception as e:
            self.send({'error':str(e)},400)

if __name__=='__main__':
    try:
        server=ThreadingHTTPServer(('127.0.0.1',8765),Handler)
    except OSError:
        # 桌面启动器已提供 HTTP 时，当前进程只承担 DSH 的 MCP stdio。
        mcp_loop()
    else:
        threading.Thread(target=mcp_loop,daemon=True).start()
        try: server.serve_forever()
        except KeyboardInterrupt: pass
