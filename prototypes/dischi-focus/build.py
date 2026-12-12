import base64
import os
d=os.path.dirname(os.path.abspath(__file__))+'/'
f=d+'../../public/fonts/'
b=lambda n:base64.b64encode(open(f+n,'rb').read()).decode()
s=open(d+'src.html').read().replace('__INTER__',b('inter-latin-wght-normal.woff2')).replace('__LEXEND__',b('lexend-latin-wght-normal.woff2'))
open(d+'prototipo-dischi.html','w').write(s)
print(len(s))
