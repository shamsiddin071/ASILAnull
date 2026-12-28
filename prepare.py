"""Rasmlarni tayyorlaydi: fonni qoraytiradi, yorug'likni tekislaydi, photos.js yozadi.

Ishlatish (raqamli-portret papkasidan):  python tools/prepare.py [preview_papka]
Asl rasmlar o'zgarmaydi. Yangi rasm qo'shish uchun PHOTOS ro'yxatiga yozuv qo'shing.
"""
import base64, json, os, sys
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.dirname(ROOT)

# eyes: ikkala ko'z qorachig'i; crop: x0,y0,x1,y1; fg/bg: aniq odam / aniq fon bo'lgan ko'pburchaklar
PHOTOS = [
    dict(file="1.JPG", eyes=[(436, 248), (519, 296)], crop=(0, 10, 720, 838),
         area=[(0,310),(170,308),(235,318),(262,180),(330,80),(400,35),(520,35),(600,120),(625,260),(610,330),(560,415),(610,470),(660,620),(720,740),(720,838),(80,838),(40,660),(0,672)],
         fg=[[(330,130),(420,60),(520,80),(590,180),(590,280),(540,380),(440,440),(340,640),(250,650),(190,560),(200,450),(250,330),(280,200)],
             [(20,340),(150,335),(170,430),(20,445)],
             [(60,480),(170,470),(300,650),(480,430),(560,440),(640,640),(690,760),(690,836),(110,836)]],
         bg=[]),
    dict(file="2.JPG", rim=1, eyes=[(333, 318), (430, 388)], crop=(0, 90, 720, 961),
         area=[(0,510),(90,495),(165,360),(185,210),(280,150),(420,130),(520,160),(600,230),(585,370),(540,455),(600,560),(650,720),(700,890),(705,961),(0,961)],
         fg=[[(270,220),(400,160),(500,220),(550,300),(530,420),(400,540),(260,520),(235,380)],
             [(180,390),(230,420),(240,500),(480,440),(540,500),(620,720),(670,940),(20,940),(30,640),(110,560)]],
         bg=[]),
    dict(file="3.JPG", eyes=[(362, 413), (418, 443)], crop=(90, 290, 690, 850),
         area=[(140,770),(165,690),(195,590),(235,530),(305,490),(320,380),(370,320),(440,312),(500,350),(503,440),(495,535),(540,575),(590,670),(645,760),(640,820),(600,862),(500,842),(195,842),(150,800)],
         fg=[[(340,370),(420,330),(478,370),(484,420),(462,436),(460,490),(476,520),(400,610),(330,520)],
             [(220,570),(330,560),(480,560),(540,610),(620,770),(590,840),(480,770),(480,835),(215,835),(170,760),(200,650)]],
         bg=[[(474,436),(510,436),(510,488),(470,488)]]),
    dict(file="4.JPG", eyes=[(438, 237), (566, 267)], crop=(0, 0, 720, 961),
         area=[(0,600),(100,575),(80,480),(95,390),(150,290),(220,240),(300,255),(285,190),(320,90),(400,0),(640,0),(690,90),(675,220),(620,305),(600,368),(720,405),(720,961),(0,961)],
         fg=[[(340,120),(430,20),(600,20),(660,120),(630,270),(560,400),(440,460),(340,300)],
             [(120,400),(200,290),(300,300),(350,440),(300,560),(180,600),(110,500)],
             [(20,620),(120,610),(330,560),(560,410),(700,430),(712,955),(8,955)]],
         bg=[]),
]


def poly(shape, pts):
    m = np.zeros(shape, np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return m


def person_mask(im, p):
    h, w = im.shape[:2]
    area = cv2.dilate(poly((h, w), p["area"]), np.ones((9, 9), np.uint8))
    m = np.full((h, w), cv2.GC_BGD, np.uint8)
    m[area > 0] = cv2.GC_PR_FGD
    for f in p["fg"]:
        m[poly((h, w), f) > 0] = cv2.GC_FGD
    for b in p["bg"]:
        m[poly((h, w), b) > 0] = cv2.GC_BGD
    cv2.grabCut(im, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 6, cv2.GC_INIT_WITH_MASK)
    a = np.where((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    if n > 1:
        a[lab != 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])] = 0
    a = cv2.morphologyEx(a, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    a = cv2.erode(a, np.ones((3, 3), np.uint8))
    return cv2.GaussianBlur(a.astype(np.float32) / 255, (0, 0), 1.6)


def grade(im, mask, p):
    h, w = im.shape[:2]
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)
    L = cv2.createCLAHE(1.6, (6, 6)).apply(lab[..., 0])
    lab[..., 0] = cv2.addWeighted(L, 0.6, lab[..., 0], 0.4, 0)
    f = cv2.cvtColor(lab, cv2.COLOR_LAB2BGR).astype(np.float32)
    f += 0.7 * (f - cv2.GaussianBlur(f, (0, 0), 1.4))
    (x0, y0), (x1, y1) = p["eyes"]
    cx, cy, d = (x0 + x1) / 2, (y0 + y1) / 2, np.hypot(x1 - x0, y1 - y0)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    r = np.hypot((xx - cx) * 0.9, yy - (cy + 0.3 * d)) / d
    t = np.clip((r - 1.3) / 3.1, 0, 1)
    fall = 1 - 0.86 * (t * t * (3 - 2 * t))          # yuz yorug', kiyim asta qorong'ilashadi
    # soch chetida qolgan yorug' devor hoshiyasini so'ndirish
    core = cv2.erode((mask > .5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)), borderValue=1)
    band = cv2.GaussianBlur(1 - core.astype(np.float32), (0, 0), 3) * (yy < cy + 0.1 * d) * p.get("rim", 0)
    band *= np.clip(r - 1.25, 0, 0.5) * 2             # yuzga tegmaydi
    lum = f.mean(axis=2)
    f *= (1 - band * (1 - np.minimum(1, 52 / np.maximum(lum, 1))))[..., None]
    c = p["crop"]
    edge = np.minimum.reduce([xx - c[0], c[2] - xx, c[3] - yy]) / (0.09 * h)
    edge = np.clip(edge, 0, 1); edge = edge * edge * (3 - 2 * edge)
    return np.clip(f, 0, 255) * (fall * edge * mask)[..., None]


def main():
    prev = sys.argv[1] if len(sys.argv) > 1 else None
    out = []
    for p in PHOTOS:
        im = cv2.imread(os.path.join(SRC, p["file"]))
        g = grade(im, person_mask(im, p), p)
        x0, y0, x1, y1 = p["crop"]
        g = np.clip(g[y0:y1, x0:x1], 0, 255).astype(np.uint8)
        ok, buf = cv2.imencode(".jpg", g, [cv2.IMWRITE_JPEG_QUALITY, 93])
        out.append(dict(name=p["file"], w=x1 - x0, h=y1 - y0,
                        eyes=[[x - x0, y - y0] for x, y in p["eyes"]],
                        src="data:image/jpeg;base64," + base64.b64encode(buf).decode()))
        if prev:
            cv2.imwrite(os.path.join(prev, p["file"][:-4] + "_prep.png"), g)
    if prev:
        tiles = [cv2.imread(os.path.join(prev, p["file"][:-4] + "_prep.png")) for p in PHOTOS]
        cv2.imwrite(os.path.join(prev, "sheet.png"),
                    np.hstack([cv2.resize(t, (int(t.shape[1] * 760 / t.shape[0]), 760)) for t in tiles]))
    with open(os.path.join(ROOT, "photos.js"), "w", encoding="utf-8") as fh:
        fh.write("// tools/prepare.py yaratgan fayl\nwindow.PHOTOS = " + json.dumps(out) + ";\n")
    print([(o["name"], o["w"], o["h"], len(o["src"]) // 1024) for o in out])


main()
