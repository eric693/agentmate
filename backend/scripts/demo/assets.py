#!/usr/bin/env python3
"""產生範例資料用的物件照片（扁平插畫）與文件 PDF。
用法：python3 assets.py <照片輸出資料夾> <文件輸出資料夾>
"""
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

FONT = '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'
W, H = 1200, 800


def font(size):
    return ImageFont.truetype(FONT, size)


def shade(c, k):
    return tuple(max(0, min(255, int(v * k))) for v in c)


def room(path, kind, seed):
    rnd = random.Random(seed)
    wall = rnd.choice([(236, 230, 218), (225, 232, 236), (240, 236, 228), (228, 234, 226), (238, 228, 222)])
    floor = rnd.choice([(176, 134, 96), (196, 160, 120), (150, 112, 82), (205, 200, 192)])
    img = Image.new('RGB', (W, H), wall)
    d = ImageDraw.Draw(img)
    horizon = 520
    # 地板（木紋）
    d.rectangle([0, horizon, W, H], fill=floor)
    for x in range(-200, W + 200, 90):
        d.line([(W / 2 + (x - W / 2) * 0.35, horizon), (x, H)], fill=shade(floor, 0.9), width=2)
    d.line([(0, horizon), (W, horizon)], fill=shade(wall, 0.8), width=6)

    def window(x0, x1, top=110, bottom=430):
        d.rectangle([x0 - 10, top - 10, x1 + 10, bottom + 10], fill=(250, 250, 250))
        sky = (170, 205, 232)
        d.rectangle([x0, top, x1, bottom], fill=sky)
        for i in range(4):  # 遠方大樓
            bx = x0 + 20 + i * (x1 - x0) // 4
            d.rectangle([bx, bottom - rnd.randint(80, 220), bx + (x1 - x0) // 6, bottom], fill=(140, 160, 180))
        d.line([((x0 + x1) / 2, top), ((x0 + x1) / 2, bottom)], fill=(250, 250, 250), width=8)

    if kind == '外觀':
        img = Image.new('RGB', (W, H), (178, 210, 236))
        d = ImageDraw.Draw(img)
        d.rectangle([0, 640, W, H], fill=(120, 120, 120))
        bw = rnd.choice([(214, 206, 196), (190, 196, 204), (222, 214, 200)])
        floors = rnd.randint(8, 14)
        d.rectangle([330, 640 - floors * 42, 870, 640], fill=bw)
        for f in range(floors):
            y = 640 - (f + 1) * 42 + 8
            for c in range(5):
                d.rectangle([350 + c * 104, y, 430 + c * 104, y + 26], fill=(120, 150, 175))
        d.rectangle([540, 590, 660, 640], fill=(80, 70, 60))
        for tx in (120, 1020):
            d.rectangle([tx - 8, 520, tx + 8, 640], fill=(110, 80, 60))
            d.ellipse([tx - 70, 400, tx + 70, 540], fill=(90, 150, 90))
    elif kind == '客廳':
        window(140, 520)
        d.rectangle([600, 370, 1080, 470], fill=(110, 120, 135))  # 沙發
        d.rectangle([600, 330, 1080, 380], fill=(95, 105, 120))
        d.rectangle([580, 340, 620, 480], fill=(95, 105, 120))
        d.rectangle([1060, 340, 1100, 480], fill=(95, 105, 120))
        d.ellipse([700, 520, 980, 600], fill=(225, 215, 200))  # 地毯
        d.rectangle([760, 480, 920, 510], fill=(120, 90, 60))  # 茶几
        d.rectangle([800, 160, 960, 290], fill=(70, 80, 90))  # 掛畫
    elif kind == '主臥':
        window(760, 1080)
        d.rectangle([160, 360, 640, 500], fill=(245, 245, 245))  # 床
        d.rectangle([160, 280, 640, 370], fill=(150, 120, 95))
        d.rectangle([190, 330, 330, 380], fill=(230, 225, 215))
        d.rectangle([470, 330, 610, 380], fill=(230, 225, 215))
        d.rectangle([160, 420, 640, 500], fill=(170, 190, 205))
        d.rectangle([660, 400, 740, 500], fill=(150, 120, 95))  # 床頭櫃
        d.ellipse([675, 340, 725, 395], fill=(250, 230, 170))
    elif kind == '廚房':
        d.rectangle([100, 330, 1100, 520], fill=(245, 245, 245))  # 櫥櫃
        d.rectangle([100, 310, 1100, 335], fill=(90, 90, 95))  # 檯面
        for x in range(100, 1100, 200):
            d.rectangle([x + 10, 345, x + 190, 510], outline=(210, 210, 210), width=3)
        d.rectangle([100, 100, 1100, 230], fill=(240, 240, 240))  # 吊櫃
        d.rectangle([480, 250, 720, 300], fill=(60, 60, 60))  # 抽油煙機
        d.rectangle([800, 330, 1000, 520], fill=(200, 205, 210))
    elif kind == '衛浴':
        d.rectangle([0, 0, W, horizon], fill=(232, 236, 238))
        for x in range(0, W, 80):
            d.line([(x, 0), (x, horizon)], fill=(215, 220, 224), width=2)
        for y in range(0, horizon, 80):
            d.line([(0, y), (W, y)], fill=(215, 220, 224), width=2)
        d.rectangle([150, 360, 450, 470], fill=(250, 250, 250))  # 洗手台
        d.rectangle([220, 150, 380, 330], fill=(200, 220, 230))  # 鏡子
        d.rounded_rectangle([600, 380, 1080, 520], radius=40, fill=(250, 250, 250))  # 浴缸
    else:  # 陽台 / 餐廳
        window(300, 900, 90, 470)
        d.rectangle([450, 430, 750, 460], fill=(120, 90, 60))
        d.rectangle([470, 460, 490, 560], fill=(120, 90, 60))
        d.rectangle([710, 460, 730, 560], fill=(120, 90, 60))

    # 標籤
    d.rounded_rectangle([30, 30, 30 + 40 + len(kind) * 46, 100], radius=14, fill=(31, 78, 121))
    d.text((50, 38), kind, fill='white', font=font(44))
    d.text((W - 230, H - 60), '示範照片', fill=(255, 255, 255), font=font(36), stroke_width=2, stroke_fill=(0, 0, 0))
    img.save(path, 'JPEG', quality=82)


def pdf(path, title, lines):
    pdfmetrics.registerFont(TTFont('zh', FONT, subfontIndex=0))
    c = canvas.Canvas(path, pagesize=A4)
    w, h = A4
    c.setFont('zh', 22)
    c.drawCentredString(w / 2, h - 80, title)
    c.setFont('zh', 11)
    c.setFillColorRGB(0.8, 0.1, 0.1)
    c.drawCentredString(w / 2, h - 104, '（系統範例文件，非正式契約）')
    c.setFillColorRGB(0, 0, 0)
    y = h - 150
    for ln in lines:
        c.setFont('zh', 12)
        c.drawString(60, y, ln)
        y -= 24
    c.rect(60, 90, w - 120, 90)
    c.drawString(75, 155, '委託人簽章：______________')
    c.drawString(330, 155, '受託人簽章：______________')
    c.drawString(75, 115, '中華民國　　年　　月　　日')
    c.save()


def main():
    photo_dir, doc_dir = sys.argv[1], sys.argv[2]
    os.makedirs(photo_dir, exist_ok=True)
    os.makedirs(doc_dir, exist_ok=True)
    kinds = ['外觀', '客廳', '主臥', '廚房', '衛浴', '陽台']
    for i in range(16):
        for j, k in enumerate(kinds):
            room(os.path.join(photo_dir, f'demo-{i:02d}-{j}.jpg'), k, i * 10 + j)
    pdf(os.path.join(doc_dir, 'mandate.pdf'), '不動產專任委託銷售契約書', [
        '委託人（以下簡稱甲方）茲委託受託人（以下簡稱乙方）銷售下列不動產：',
        '一、委託標的：詳物件資料（地址、權狀坪數、建物型態）。',
        '二、委託期間：自簽約日起三個月。',
        '三、委託價格：如物件資料所載之開價，甲方同意之底價另行約定。',
        '四、服務報酬：成交時甲方支付成交價百分之四之服務費。',
        '五、委託期間內甲方不得自行出售或另委託他人銷售。',
        '六、乙方應定期向甲方報告銷售狀況、帶看與出價情形。',
        '七、其他未盡事宜，依不動產經紀業管理條例及相關法令辦理。',
    ])
    pdf(os.path.join(doc_dir, 'disclosure.pdf'), '不動產說明書', [
        '一、標的物權利：所有權全部，無他項權利設定（以謄本為準）。',
        '二、建物現況：屋齡、樓層、格局、增建情形詳附表。',
        '三、使用管制：都市計畫住宅區。',
        '四、重要交易條件：付款方式、交屋日期依買賣契約約定。',
        '五、其他重要事項：無輻射屋、海砂屋、非凶宅（屋主切結）。',
        '六、周邊環境：近捷運站、學區、公園、市場。',
    ])
    pdf(os.path.join(doc_dir, 'offer.pdf'), '要約書', [
        '買方茲以下列條件向賣方提出購買要約：',
        '一、購買標的：如物件資料所載。',
        '二、要約價格：新臺幣　　　　萬元整。',
        '三、要約有效期間：自簽署日起三日內。',
        '四、本要約經賣方簽章承諾後，雙方應於七日內簽訂買賣契約。',
    ])
    print('ok')


if __name__ == '__main__':
    main()
