import React, { useEffect, useMemo, useState } from "react";

// Helper: clamp & parse numbers safely
const num = (v, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

// Pricing formula — tweakable defaults
const DEFAULT_RULES = {
  basePerOVRPoint: 100000, // base price per OVR point above 60
  ovrFloor: 60,            // OVR below this contributes 0 to base
  positionFactor: {
    Forward: 1.2,
    Midfielder: 1.1,
    Defender: 1.0,
    Goalkeeper: 0.9,
  },
  perfFactor: {
    "-2": 0.9,
    "-1": 0.95,
    "0": 1.0,
    "1": 1.1,
    "2": 1.2,
  },
  ageBrackets: [
    { min: 0,  max: 17,  factor: 1.4 },
    { min: 18, max: 22,  factor: 1.3 },
    { min: 23, max: 27,  factor: 1.2 },
    { min: 28, max: 31,  factor: 1.1 },
    { min: 32, max: 34,  factor: 0.9 },
    { min: 35, max: 99,  factor: 0.75 },
  ],
};

function calcAgeFactor(age, rules) {
  const a = num(age);
  const br = rules.ageBrackets.find(b => a >= b.min && a <= b.max);
  return br ? br.factor : 1;
}

function calcPrice(p, rules) {
  const OVR = num(p.OVR);
  const age = num(p.Age);
  const pos = p.Position || "Defender";
  const perf = String(p.Performance_Last5 ?? "0");

  const base = Math.max(0, (OVR - rules.ovrFloor)) * rules.basePerOVRPoint;
  const price = base
    * (rules.positionFactor[pos] ?? 1)
    * (rules.perfFactor[perf] ?? 1)
    * calcAgeFactor(age, rules);
  return Math.round(price);
}

function currency(n) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
}

const EMPTY_PLAYER = { Name: "", OVR: "", Age: "", Position: "Forward", Performance_Last5: 0, ToBuy: false };

export default function App() {
  const [budget, setBudget] = useState(() => {
    const v = localStorage.getItem("mm_budget");
    return v ? Number(v) : 0;
  });
  const [players, setPlayers] = useState(() => {
    const v = localStorage.getItem("mm_players");
    return v ? JSON.parse(v) : [];
  });
  const [rules, setRules] = useState(() => {
    const v = localStorage.getItem("mm_rules");
    return v ? JSON.parse(v) : DEFAULT_RULES;
  });
  const [search, setSearch] = useState("");
  const [view, setView] = useState("table"); // table | cards

  useEffect(() => {
    localStorage.setItem("mm_budget", String(budget));
  }, [budget]);
  useEffect(() => {
    localStorage.setItem("mm_players", JSON.stringify(players));
  }, [players]);
  useEffect(() => {
    localStorage.setItem("mm_rules", JSON.stringify(rules));
  }, [rules]);

  const computed = useMemo(() => {
    const priced = players.map(p => ({ ...p, price: calcPrice(p, rules) }));
    const selectedSpend = priced.filter(p => p.ToBuy).reduce((s, p) => s + p.price, 0);
    const remaining = Math.max(0, budget - selectedSpend);

    const prices = priced.map(p => p.price).sort((a, b) => a - b);
    const q = (k) => {
      if (prices.length === 0) return 0;
      const idx = Math.floor((prices.length - 1) * k);
      return prices[idx];
    };
    const q25 = q(0.25), q75 = q(0.75);
    return { priced, selectedSpend, remaining, q25, q75 };
  }, [players, rules, budget]);

  const addPlayer = () => setPlayers(p => [...p, { ...EMPTY_PLAYER, id: crypto.randomUUID() }]);
  const clearAll = () => {
    if (!confirm("مسح كل اللاعبين؟")) return;
    setPlayers([]);
  };

  const importCSV = (text) => {
    // Very small CSV: Name,OVR,Age,Position,Performance_Last5
    const lines = text.trim().split(/\r?\n/);
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const row = lines[i].split(",");
      if (row.length < 5) continue;
      const [Name, OVR, Age, Position, Performance_Last5] = row;
      out.push({ id: crypto.randomUUID(), Name, OVR: Number(OVR), Age: Number(Age), Position, Performance_Last5: Number(Performance_Last5), ToBuy: false });
    }
    setPlayers(prev => [...prev, ...out]);
  };

  const exportCSV = () => {
    const head = "Name,OVR,Age,Position,Performance_Last5\n";
    const rows = players.map(p => [p.Name, p.OVR, p.Age, p.Position, p.Performance_Last5].join(",")).join("\n");
    const blob = new Blob([head + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "players.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const filtered = computed.priced.filter(p => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.Name || "").toLowerCase().includes(q) ||
      String(p.OVR).includes(q) ||
      String(p.Age).includes(q) ||
      (p.Position || "").toLowerCase().includes(q)
    );
  });

  const priceBadgeClass = (price) => {
    if (price >= computed.q75) return "bg-green-100 text-green-700 ring-1 ring-green-300";
    if (price <= computed.q25) return "bg-red-100 text-red-700 ring-1 ring-red-300";
    return "bg-yellow-100 text-yellow-700 ring-1 ring-yellow-300";
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-neutral-900 text-white grid place-items-center text-sm font-bold">MM</div>
          <div className="flex-1">
            <h1 className="text-xl font-bold">Efootball Manager – Budget & Pricing</h1>
            <p className="text-sm text-neutral-500">خطتك الذكية لإدارة الصفقات – ادخل اللاعبين، علّم اللي هتشتريه، وشوف الميزانية المتبقية فوريًا.</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setView(view === "table" ? "cards" : "table")} className="px-3 py-2 rounded-xl bg-neutral-900 text-white text-sm">{view === "table" ? "عرض كروت" : "عرض جدول"}</button>
            <button onClick={addPlayer} className="px-3 py-2 rounded-xl bg-blue-600 text-white text-sm">+ لاعب</button>
            <button onClick={exportCSV} className="px-3 py-2 rounded-xl bg-neutral-200 text-neutral-900 text-sm">تصدير CSV</button>
            <label className="px-3 py-2 rounded-xl bg-neutral-200 text-neutral-900 text-sm cursor-pointer">
              استيراد CSV
              <input type="file" accept=".csv" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => importCSV(String(reader.result));
                reader.readAsText(f);
              }} />
            </label>
            <button onClick={clearAll} className="px-3 py-2 rounded-xl bg-red-600 text-white text-sm">مسح الكل</button>
          </div>
        </div>
      </header>

      {/* Top controls */}
      <section className="max-w-7xl mx-auto px-4 mt-6 grid md:grid-cols-3 gap-4">
        <div className="p-4 bg-white rounded-2xl shadow-sm border">
          <h2 className="font-semibold mb-2">💰 المبلغ الموجود حاليًا في النادي</h2>
          <input
            type="number"
            className="w-full px-3 py-2 border rounded-xl"
            value={budget}
            onChange={(e) => setBudget(num(e.target.value, 0))}
            placeholder="اكتب الميزانية بالدولار"
          />
          <div className="mt-3 text-sm text-neutral-600">الصرف المخطط: <span className="font-semibold">{currency(computed.selectedSpend)}</span></div>
          <div className="mt-1 text-sm">المتبقي بعد الشراء: <span className="font-semibold text-green-700">{currency(computed.remaining)}</span></div>
        </div>

        <div className="p-4 bg-white rounded-2xl shadow-sm border">
          <h2 className="font-semibold mb-2">🔎 بحث سريع</h2>
          <input value={search} onChange={(e)=>setSearch(e.target.value)} placeholder="ابحث بالاسم / المركز / العمر / OVR" className="w-full px-3 py-2 border rounded-xl" />
          <p className="text-xs text-neutral-500 mt-2">لمعرفة الأغلى/الأقل: شارة السعر خضراء = أعلى شريحة، صفراء = متوسطة، حمراء = أقل شريحة.</p>
        </div>

        <div className="p-4 bg-white rounded-2xl shadow-sm border">
          <h2 className="font-semibold mb-2">⚙️ قواعد التسعير (تقدر تعدّل)</h2>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label className="col-span-2">Base لكل نقطة OVR فوق {rules.ovrFloor}
              <input type="number" className="w-full px-2 py-1 border rounded-xl mt-1" value={rules.basePerOVRPoint}
                onChange={(e)=> setRules(r=>({...r, basePerOVRPoint: num(e.target.value, r.basePerOVRPoint)})) } />
            </label>
            <label>OVR Floor
              <input type="number" className="w-full px-2 py-1 border rounded-xl mt-1" value={rules.ovrFloor}
                onChange={(e)=> setRules(r=>({...r, ovrFloor: num(e.target.value, r.ovrFloor)})) } />
            </label>
            <label>Forward ×
              <input type="number" step="0.01" className="w-full px-2 py-1 border rounded-xl mt-1" value={rules.positionFactor.Forward}
                onChange={(e)=> setRules(r=>({...r, positionFactor: {...r.positionFactor, Forward: num(e.target.value, r.positionFactor.Forward)}})) } />
            </label>
            <label>Midfielder ×
              <input type="number" step="0.01" className="w-full px-2 py-1 border rounded-xl mt-1" value={rules.positionFactor.Midfielder}
                onChange={(e)=> setRules(r=>({...r, positionFactor: {...r.positionFactor, Midfielder: num(e.target.value, r.positionFactor.Midfielder)}})) } />
            </label>
            <label>Defender ×
              <input type="number" step="0.01" className="w-full px-2 py-1 border rounded-xl mt-1" value={rules.positionFactor.Defender}
                onChange={(e)=> setRules(r=>({...r, positionFactor: {...r.positionFactor, Defender: num(e.target.value, r.positionFactor.Defender)}})) } />
            </label>
            <label>Goalkeeper ×
              <input type="number" step="0.01" className="w-full px-2 py-1 border rounded-xl mt-1" value={rules.positionFactor.Goalkeeper}
                onChange={(e)=> setRules(r=>({...r, positionFactor: {...r.positionFactor, Goalkeeper: num(e.target.value, r.positionFactor.Goalkeeper)}})) } />
            </label>
          </div>
        </div>
      </section>

      {/* Table/Card view */}
      <main className="max-w-7xl mx-auto px-4 mt-6 mb-24">
        {view === "table" ? (
          <div className="overflow-x-auto bg-white border rounded-2xl shadow-sm">
            <table className="min-w-full text-sm">
              <thead className="bg-neutral-100">
                <tr className="text-left">
                  <th className="p-3">شراء</th>
                  <th className="p-3">الاسم</th>
                  <th className="p-3">OVR</th>
                  <th className="p-3">Age</th>
                  <th className="p-3">Position</th>
                  <th className="p-3">Performance</th>
                  <th className="p-3">السعر المتوقع</th>
                  <th className="p-3">إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p, idx) => (
                  <tr key={p.id} className="border-t">
                    <td className="p-3">
                      <input type="checkbox" checked={p.ToBuy} onChange={(e)=>{
                        const v = e.target.checked;
                        setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, ToBuy: v } : it));
                      }} />
                    </td>
                    <td className="p-3">
                      <input className="px-2 py-1 border rounded-lg" value={p.Name}
                        onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Name: e.target.value } : it)) } />
                    </td>
                    <td className="p-3 w-24">
                      <input type="number" className="w-full px-2 py-1 border rounded-lg" value={p.OVR}
                        onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, OVR: num(e.target.value) } : it)) } />
                    </td>
                    <td className="p-3 w-24">
                      <input type="number" className="w-full px-2 py-1 border rounded-lg" value={p.Age}
                        onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Age: num(e.target.value) } : it)) } />
                    </td>
                    <td className="p-3">
                      <select className="px-2 py-1 border rounded-lg" value={p.Position}
                        onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Position: e.target.value } : it)) }>
                        {Object.keys(DEFAULT_RULES.positionFactor).map(x => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </td>
                    <td className="p-3">
                      <select className="px-2 py-1 border rounded-lg" value={p.Performance_Last5}
                        onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Performance_Last5: Number(e.target.value) } : it)) }>
                        {[-2,-1,0,1,2].map(x => <option key={x} value={x}>{x}</option>)}
                      </select>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-1 rounded-lg font-semibold ${priceBadgeClass(p.price)}`}>{currency(p.price)}</span>
                    </td>
                    <td className="p-3">
                      <button className="px-3 py-1 rounded-lg bg-neutral-200" onClick={()=> setPlayers(arr => arr.filter(it => it.id !== p.id))}>حذف</button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-neutral-500">لا يوجد لاعبين بعد — اضف أول لاعب من زر "+ لاعب" بالأعلى.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(p => (
              <div key={p.id} className="p-4 bg-white border rounded-2xl shadow-sm">
                <div className="flex items-center justify-between">
                  <input className="px-2 py-1 border rounded-lg font-semibold" value={p.Name}
                    onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Name: e.target.value } : it)) } />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.ToBuy} onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, ToBuy: e.target.checked } : it)) } /> شراء</label>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <label>OVR<input type="number" className="w-full px-2 py-1 border rounded-lg mt-1" value={p.OVR} onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, OVR: num(e.target.value) } : it)) } /></label>
                  <label>Age<input type="number" className="w-full px-2 py-1 border rounded-lg mt-1" value={p.Age} onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Age: num(e.target.value) } : it)) } /></label>
                  <label>Position<select className="w-full px-2 py-1 border rounded-lg mt-1" value={p.Position} onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Position: e.target.value } : it)) }>{Object.keys(DEFAULT_RULES.positionFactor).map(x => <option key={x} value={x}>{x}</option>)}</select></label>
                  <label>Performance<select className="w-full px-2 py-1 border rounded-lg mt-1" value={p.Performance_Last5} onChange={(e)=> setPlayers(arr => arr.map(it => it.id === p.id ? { ...it, Performance_Last5: Number(e.target.value) } : it)) }>{[-2,-1,0,1,2].map(x => <option key={x} value={x}>{x}</option>)}</select></label>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className={`px-2 py-1 rounded-lg font-semibold ${priceBadgeClass(calcPrice(p, rules))}`}>{currency(calcPrice(p, rules))}</span>
                  <button className="px-3 py-1 rounded-lg bg-neutral-200" onClick={()=> setPlayers(arr => arr.filter(it => it.id !== p.id))}>حذف</button>
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="p-6 text-center text-neutral-500">لا يوجد لاعبين بعد — اضف أول لاعب من زر "+ لاعب" بالأعلى.</div>
            )}
          </div>
        )}
      </main>

      {/* Footer sticky summary */}
      <footer className="fixed bottom-0 left-0 right-0 bg-white border-t shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-3 grid md:grid-cols-3 gap-2 text-sm">
          <div>📈 عدد اللاعبين: <span className="font-semibold">{players.length}</span></div>
          <div>🛒 الصرف المخطط: <span className="font-semibold">{currency(computed.selectedSpend)}</span></div>
          <div>✅ المتبقي من الميزانية: <span className="font-semibold text-green-700">{currency(computed.remaining)}</span></div>
        </div>
      </footer>
    </div>
  );
}
