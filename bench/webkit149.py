"""Run from repository root in an isolated WebKitGTK test session."""
import sys,ctypes as ct,pathlib,subprocess
version,mode,rep=sys.argv[1:4]
assert version in ('148','149')
if mode=='health':
 src=pathlib.Path('bench/health149.js').read_bytes()
elif mode=='loop':
 src=subprocess.check_output(['node','bench/loop149.cjs'])
else:
 src=subprocess.check_output(['node','bench/compare149.cjs',mode,rep])
bits=mode[:2] if mode not in ('loop','health') else '00'
renderer='canvas' if 'canvas' in mode else 'webgl2'
url=pathlib.Path(f'versions/v{version}/index.html').resolve().as_uri()
url+=f'?renderer={renderer}&simd={bits[0]}&worker={bits[1]}'
done=False
from ctypes import c_void_p as P,c_char_p as S,c_int as I,CFUNCTYPE as CB
W=ct.CDLL('libwebkit2gtk-4.1.so.0')
def ptr(f,*args):
 f.restype=P
 return P(f(*args))
def string(f,*args):
 f.restype=S
 return f(*args)
W.gtk_init(None,None)
win=ptr(W.gtk_window_new,0);W.gtk_window_set_default_size(win,1280,720)
web=ptr(W.webkit_web_view_new);cfg=ptr(W.webkit_web_view_get_settings,web)
W.webkit_settings_set_enable_webgl(cfg,1)
W.webkit_settings_set_hardware_acceleration_policy(cfg,1)
W.gtk_container_add(win,web);W.gtk_widget_show_all(win)
@CB(None,P,P,P)
def title(w,pspec,unused):
 global done
 s=string(W.webkit_web_view_get_title,web)
 if s:print(s.decode(),flush=True)
 if s and s.startswith(b'DONE'):
  done=not s.startswith(b'DONE Error')
  W.gtk_main_quit()
@CB(None,P,P,P)
def finish(a,res,d):
 err=P();val=ptr(W.webkit_web_view_evaluate_javascript_finish,web,P(res),ct.byref(err))
 if err.value:print('ERROR',ct.cast(err,ct.POINTER(P))[1],ct.cast(ct.cast(err,ct.POINTER(P))[1],S).value,flush=True);W.gtk_main_quit()
 elif val and val.value:print('result',string(W.jsc_value_to_string,val),flush=True)
@CB(None,P,I,P)
def ready(w,stage,ctx):
 if stage!=3:return
 W.webkit_web_view_evaluate_javascript(web,src,ct.c_long(-1),None,None,None,finish,None)
W.g_signal_connect_data(web,b'notify::title',title,None,None,0)
W.g_signal_connect_data(web,b'load-changed',ready,None,None,0)
W.webkit_web_view_load_uri(web,url.encode())
W.gtk_main()
if not done:sys.exit(1)
