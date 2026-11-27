"""Writes tests/fixtures/heavy.pdf: one page holding a large noisy JPEG (needs Pillow and Node)."""
import os, random, subprocess
from PIL import Image, ImageFilter
here = os.path.dirname(os.path.abspath(__file__))
fx = os.path.join(here, "fixtures")
random.seed(1)
w, h = 1800, 2400
Image.frombytes("RGB", (w, h), bytes(random.getrandbits(8) for _ in range(w * h * 3))).filter(ImageFilter.GaussianBlur(1)).save(os.path.join(fx, "heavy.jpg"), quality=95)
subprocess.check_call(["node", "-e", """
const {PDFDocument}=require('pdf-lib');const fs=require('fs');const fx=process.argv[1];
(async()=>{const d=await PDFDocument.create();const img=await d.embedJpg(fs.readFileSync(fx+'/heavy.jpg'));
d.addPage([595,842]).drawImage(img,{x:0,y:0,width:595,height:842});fs.writeFileSync(fx+'/heavy.pdf',await d.save())})()""", fx], cwd=os.path.dirname(here))
