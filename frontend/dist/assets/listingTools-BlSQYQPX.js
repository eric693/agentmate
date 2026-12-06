import{p as m,l as d,P as l}from"./labels-DRJ9heWW.js";function k(e){var n,c,$;const o=(e.documents??[]).map(a=>a.kind),r=e.propertyType==="LAND"||e.propertyType==="PARKING",i=[{label:"照片 5 張以上",ok:(((n=e.photos)==null?void 0:n.length)??0)>=5,weight:20,tip:`目前 ${((c=e.photos)==null?void 0:c.length)??0} 張，平台上照片多的物件點閱率高很多`},{label:"價格",ok:e.price!=null,weight:10,tip:"填開價"},{label:"坪數",ok:e.buildingPing!=null||r&&e.landPing!=null,weight:10,tip:"填權狀坪數"},{label:"格局",ok:r||e.rooms!=null,weight:5,tip:"填房廳衛"},{label:"樓層",ok:r||!!e.floor,weight:5,tip:"填所在樓層／總樓層"},{label:"屋齡",ok:r||e.builtYear!=null,weight:5,tip:"填建築完成年"},{label:"物件介紹 80 字以上",ok:(e.description??"").length>=80,weight:10,tip:"寫生活機能、交通、屋況亮點"},{label:"特色標籤 3 個以上",ok:((($=e.features)==null?void 0:$.length)??0)>=3,weight:5,tip:"例：近捷運、有陽台、採光好"},{label:"對外地址（路段）",ok:!!e.addressPublic,weight:5,tip:"分享頁與刊登用，例：中山區南京東路二段"},{label:"屋主資料",ok:!!e.ownerId||!!e.owner,weight:5,tip:"連結屋主"},{label:"委託期間",ok:!!e.mandateEnd,weight:10,tip:"填委託起訖日，系統才會提醒到期"},{label:"委託書已上傳",ok:o.includes("委託書"),weight:10,tip:"到「文件」分頁上傳簽好的委託書"}],p=i.reduce((a,s)=>a+s.weight,0),g=i.filter(a=>a.ok).reduce((a,s)=>a+s.weight,0);return{score:Math.round(g/p*100),checks:i,missing:i.filter(a=>!a.ok)}}const f=e=>e>=80?"bg-green-100 text-green-700":e>=60?"bg-amber-100 text-amber-700":"bg-red-100 text-red-600";function h(e){const o=e.dealType==="SALE",r=e.builtYear?new Date().getFullYear()-e.builtYear:null;return[["類型",l[e.propertyType]],["格局",d(e)],["權狀坪數",e.buildingPing?`${Number(e.buildingPing)} 坪`:""],["主建物",e.mainPing?`${Number(e.mainPing)} 坪`:""],["土地坪數",e.landPing?`${Number(e.landPing)} 坪`:""],["樓層",e.floor?`${e.floor}${e.totalFloors?` / ${e.totalFloors}`:""} 樓`:""],["屋齡",r!=null?`${r} 年`:""],["車位",e.parking??""],["座向",e.orientation??""],["管理費",e.managementFee?`${Number(e.managementFee).toLocaleString()} 元/月`:""],["社區",e.community??""],["單價",o&&e.price&&e.buildingPing?`${(Number(e.price)/Number(e.buildingPing)).toFixed(1)} 萬/坪`:""]].filter(([,i])=>i)}function P(e,o,r){const i=e.dealType==="SALE",p=m(e.dealType,e.price),g=`${e.city??""}${e.district??""}${e.addressPublic?` ${e.addressPublic}`:""}`,u=h(e),n=e.features??[],c=[o!=null&&o.name?`${r?`${r} `:""}${o.name}`:r,o==null?void 0:o.phone].filter(Boolean).join(" "),$=[e.buildingPing?`${Number(e.buildingPing)}坪`:"",d(e),e.floor?`${e.floor}樓`:""].filter(Boolean).join("・"),a=`${e.community||e.district||""}${n[0]?`｜${n[0]}`:""}｜${$}`.slice(0,30),s=(e.description??"").trim();return[{key:"591",name:"591 房屋交易",hint:"標題限 30 字；規格欄位請照下方填，介紹貼到「屋況說明」",title:a,body:[`【${i?"出售":"出租"}】${e.title}`,`📍 ${g}`,`💰 ${p}`,"",...u.map(([t,b])=>`▸ ${t}：${b}`),n.length?`
✨ 特色：${n.join("、")}`:"",s?`
${s}`:"",c?`
📞 ${c}`:"",`物件編號 ${e.code}`].filter(t=>t!=="").join(`
`)},{key:"rakuya",name:"樂屋網",hint:"標題 25 字內；「物件特色」欄可貼特色，「詳細介紹」貼內文",title:`${e.title}｜${$}`.slice(0,25),body:[`${e.title}（${i?"售":"租"} ${p}）`,g,"","【物件資訊】",...u.map(([t,b])=>`${t}：${b}`),n.length?`
【物件特色】
${n.map(t=>`・${t}`).join(`
`)}`:"",s?`
【詳細介紹】
${s}`:"",c?`
洽詢：${c}`:""].filter(t=>t!=="").join(`
`)},{key:"fb",name:"Facebook 社團／粉專",hint:"口語、加表情符號，結尾附分享頁連結",body:[`🏠 ${i?"好屋出售":"優質出租"}｜${e.title}`,`📍 ${g}`,`💰 ${p}${i&&e.price&&e.buildingPing?`（約 ${(Number(e.price)/Number(e.buildingPing)).toFixed(1)} 萬/坪）`:""}`,$?`📐 ${$}`:"",n.length?`
${n.map(t=>`✅ ${t}`).join(`
`)}`:"",s?`
${s.slice(0,300)}${s.length>300?"…":""}`:"",e.shareUrl?`
👉 看照片與詳細資料：${e.shareUrl}`:"",c?`📞 ${c}（歡迎私訊預約看屋）`:"",`
#${(e.district??"").replace(/區$/,"")}${i?"買房":"租屋"} #${l[e.propertyType]??""} #${e.city??""}${i?"房屋":"租屋"}`].filter(t=>t!=="").join(`
`)},{key:"line",name:"LINE 傳給客戶",hint:"短版，適合直接傳給配對到的客戶",body:[`【${e.title}】${p}`,`${g}・${$}`,n.slice(0,3).join("・"),e.shareUrl??""].filter(Boolean).join(`
`)}]}export{k as c,P as p,f as s};
