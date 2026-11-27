#!/usr/bin/env python3
"""牛巴士本地合同桥：同一进程提供网页 HTTP 与 DSH MCP stdio。仅使用 Python 标准库。"""
import json, sys, threading, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

ROOT=Path(__file__).resolve().parent
STORE=ROOT/'.niubashi-contract.json'
LOCK=threading.Lock()

def read_store():
    try: return json.loads(STORE.read_text('utf-8'))
    except Exception: return {'requests':{}}

def write_store(data):
    STORE.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
    try: STORE.chmod(0o600)
    except Exception: pass

def tool_reply(req_id,obj,is_error=False):
    return {'jsonrpc':'2.0','id':req_id,'result':{'content':[{'type':'text','text':json.dumps(obj,ensure_ascii=False)}],'isError':is_error}}

TOOLS=[
 {'name':'get_contract','description':'读取牛巴士网页最新提交的合同。用户说“分析牛巴士合同”时调用；只提取合同明确写明的数值，不得猜测。','inputSchema':{'type':'object','properties':{},'additionalProperties':False}},
 {'name':'submit_contract','description':'提交牛巴士合同识别结果。fields 只能包含合同明确字段，百分数填数值（3% 填 3）；evidence 给每个字段附合同原文。提交后用户会在网页确认。','inputSchema':{'type':'object','required':['requestId','fields'],'properties':{
   'requestId':{'type':'string'},'fields':{'type':'object','additionalProperties':{'type':'number','minimum':0}},
   'evidence':{'type':'object','additionalProperties':{'type':'string'}},'summary':{'type':'string'},'risks':{'type':'array','items':{'type':'string'}}
 },'additionalProperties':False}}
]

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
            if method=='initialize': result={'protocolVersion':'2024-11-05','capabilities':{'tools':{}},'serverInfo':{'name':'niubashi-contract','version':'1.0.0'}}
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

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def cors(self):
        self.send_header('Access-Control-Allow-Origin','*'); self.send_header('Access-Control-Allow-Headers','Content-Type'); self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS'); self.send_header('Cache-Control','no-store')
    def send(self,obj,status=200):
        body=json.dumps(obj,ensure_ascii=False).encode(); self.send_response(status); self.send_header('Content-Type','application/json; charset=utf-8'); self.send_header('Content-Length',str(len(body))); self.cors(); self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self): self.send_response(204); self.cors(); self.end_headers()
    def do_GET(self):
        path=urlparse(self.path).path
        if path=='/status': return self.send({'ok':True})
        if path=='/result':
            rid=parse_qs(urlparse(self.path).query).get('requestId',[''])[0]
            with LOCK: r=read_store()['requests'].get(rid)
            return self.send({'result':r.get('result') if r else None})
        self.send({'error':'not found'},404)
    def do_POST(self):
        if urlparse(self.path).path!='/request': return self.send({'error':'not found'},404)
        try:
            length=int(self.headers.get('Content-Length','0'))
            if length>2_000_000: return self.send({'error':'合同过大'},413)
            text=json.loads(self.rfile.read(length))['text'].strip()
            if not text: return self.send({'error':'合同为空'},400)
            rid=str(uuid.uuid4())
            with LOCK:
                data=read_store(); data['requests'][rid]={'id':rid,'text':text,'created':__import__('time').time(),'result':None}; write_store(data)
            self.send({'requestId':rid})
        except Exception as e: self.send({'error':str(e)},400)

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
