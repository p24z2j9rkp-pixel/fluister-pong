// Headless test van de kern van Fluister-Pong: node test_pong.mjs [snel]
// Leest het <script id="kern">-blok uit index.html en speelt hele potjes met twee gesimuleerde telefoons, waarbij elk
// bericht echt als geluid (in het geheugen) door een gesimuleerde lucht gaat en door de echte ontvanger wordt gedecodeerd.
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const kern = html.match(/<script id="kern">([\s\S]*?)<\/script>/)[1];
new Function(kern)();
const K = globalThis.PongKernExport;
const { SOORT, VERSIE, SPEL, PONG, PAKKET, codeerBericht, decodeerBericht, voortgang, snelVan, goudVoor, TestWereld, PongKern, tcVanTempo } = K;
let fouten = 0;
const ok = (v, tekst) => { if (!v) { fouten++; console.log("  FOUT: " + tekst); } };

// ---------------------------------------------------------------- 1. berichtformaat
console.log("1. berichtformaat");
ok(Math.abs(PAKKET.duur - 1.6) < 1e-9 && PAKKET.tonen === 15, `een bericht is nog steeds 15 tonen en 1,6 s (nu ${PAKKET.tonen} tonen, ${PAKKET.duur} s)`);
let n = 0;
for (let balX = 0; balX < 64; balX += 7) for (let raak = 0; raak < 16; raak++) for (let effect = 0; effect < 4; effect++) for (const par of [0, 1, 2, 3]) {
  const m = { soort: SOORT.SLAG, rol: n % 2 ? "B" : "A", sessie: n % 4, volg: n % 16, kopie: n % 2, balX, raak, effect, parA: par & 1, parB: par >> 1 };
  const b = codeerBericht(m), t = decodeerBericht(b); n++;
  ok(b.length === 3 && JSON.stringify(t) === JSON.stringify(m), "SLAG heen en terug " + JSON.stringify(m));
}
for (let a = 0; a < 16; a += 3) for (let b2 = 0; b2 < 16; b2 += 5) for (const goud of [0, 1]) {
  const m = { soort: SOORT.SERVICE, rol: "B", sessie: 3, volg: 9, kopie: 1, scoreA: a, scoreB: b2, serveX: 15, reden: 1, goud };
  ok(JSON.stringify(decodeerBericht(codeerBericht(m))) === JSON.stringify(m), "SERVICE heen en terug");
}
const nieuw = codeerBericht({ soort: SOORT.NIEUW, rol: "A", sessie: 2, volg: 0, kopie: 0, token: 200, tempo: 8, versie: VERSIE });
ok((nieuw[2] & 3) === VERSIE && VERSIE !== 0, "NIEUW draagt de versie in de 2 bits die bij de oude pagina 0 moesten zijn (oude telefoon negeert het bericht)");
{ // een oude telefoon (versie 0) wordt geweigerd, en het spel van de nieuwe telefoon blijft ongemoeid
  const gebeurd = [], k = new PongKern({ nu: () => 0, zend() { }, bezet: () => false, gebeurtenis: naam => gebeurd.push(naam) });
  const oud = decodeerBericht(codeerBericht({ soort: SOORT.NIEUW, rol: "A", sessie: 1, volg: 0, kopie: 0, token: 77, tempo: 8, versie: 0 }));
  ok(k.ontvang(oud, 5, 5.3) === "versie" && k.fase === "lobby" && gebeurd.includes("versie"), "NIEUW met versie 0 wordt geweigerd met een melding");
  const goed = decodeerBericht(nieuw);
  ok(k.ontvang(goed, 5, 5.3) === "gestart" && k.fase === "spel" && k.rol === "B", "NIEUW met de eigen versie start het spel");
}
console.log(`   ${n} slagberichten heen en terug, versie ${VERSIE}`);

// ---------------------------------------------------------------- 2. baan: overtocht blijft Tc, bal komt nooit eerder in beeld
console.log("2. baan en snelheid");
for (let rally = 0; rally <= 12; rally++) for (const vuur of [false, true]) {
  const snel = snelVan(rally, vuur); let vorige = -1, stijgend = true;
  for (let i = 0; i <= 1000; i++) { const u = voortgang(i / 1000, snel); if (u < vorige - 1e-12) stijgend = false; vorige = u; }
  ok(stijgend && Math.abs(voortgang(0, snel)) < 1e-12 && Math.abs(voortgang(1, snel) - 1) < 1e-12, `voortgang loopt van 0 naar 1 (rally ${rally})`);
  const sIn = 1 - PONG.FVIS / snel;                                             // tijdfractie waarop de bal bij de ontvanger in beeld komt
  ok(Math.abs(voortgang(sIn, snel) - (1 - PONG.FVIS)) < 1e-9 && sIn >= 1 - PONG.FVIS - 1e-12, `snelle bal komt later in beeld, nooit eerder (rally ${rally})`);
}
console.log(`   zichtbaar bij de ontvanger: ${(PONG.FVIS * tcVanTempo(8)).toFixed(2)} s bij de service, ${(PONG.FVIS * tcVanTempo(8) / snelVan(8, false)).toFixed(2)} s bij rally 8, ${(PONG.FVIS * tcVanTempo(8) / snelVan(8, true)).toFixed(2)} s bij een vuurbal`);
{ let g = 0; for (let z = 0; z < 256; z++) for (let t = 1; t < 14; t++) if (goudVoor(z, t)) g++; const deel = g / (256 * 13);
  ok(deel > 0.18 && deel < 0.32 && !goudVoor(5, 0), "ongeveer een kwart van de services is goud, de eerste nooit"); console.log(`   gouden bal bij ${(deel * 100).toFixed(0)}% van de services`); }

// ---------------------------------------------------------------- 3. hele potjes door de gesimuleerde lucht
const KANALEN = { perfect: { ruis: 0.05, verlies: 0, storing: 0 }, normaal: { ruis: 0.3, verlies: 0.03, storing: 0.05 }, slecht: { ruis: 0.4, verlies: 0.2, storing: 0.1 } };
function potje(kanaal, zaad, maxTijd = 1500) {
  const tel = { raak: 0, effect: 0, vuur: 0, goud: 0, mis: 0, kwijt: 0, laat: 0, vonk: 0, bom: 0, hersteld: 0, langste: 0, dubbel: 0 };
  const w = new TestWereld({ zaad, lucht: { ...KANALEN[kanaal], zaad: zaad + 100 }, gebeurtenis: (t, naam, d) => {
    if (naam === "raak") { tel.raak++; if (d.effect === 3) tel.vuur++; else if (d.effect) tel.effect++; tel.langste = Math.max(tel.langste, d.rally); }
    if (naam === "service" && d.door === "ik" && d.goud) tel.goud++;
    if (naam === "mis") { tel.mis++; if (d.punten === 2) tel.dubbel++; }
    if (naam === "kwijt") tel.kwijt++;
    if ((naam === "tegenRaak" || naam === "service") && d.laat) tel.laat++;
    if (naam === "vonk") tel.vonk++; if (naam === "bom") tel.bom++; if (naam === "standHersteld") tel.hersteld++;
  } });
  const A = w.tel.A, B = w.tel.B, dt = 2048 / 48000;
  let maxDx = 0, maxDy = 0, maxBaan = 0, vergeleken = 0, typeFout = 0, klaarOp = null;
  for (let i = 0; i < 15; i++) w.stap(dt);
  A.kern.begin(A.app.nu());
  while (w.g < maxTijd) {
    w.stap(dt);
    const a = A.kern, b = B.kern, ba = a.bal, bb = b.bal;
    // dezelfde slag op beide telefoons: dan moet de bal op hetzelfde moment op dezelfde plek zijn
    if (a.fase === "spel" && b.fase === "spel" && ba && bb && ba.van === bb.van && a.volg === b.volg && a.rang === b.rang && !ba.laat && !bb.laat && !ba.gemist && !bb.gemist) {
      const ta = A.app.nu(), tb = B.app.nu(), sa = (ta - ba.t0) / a.Tc;
      if (ba.effect !== bb.effect || ba.snel !== bb.snel || ba.goud !== bb.goud || ba.x0 !== bb.x0 || ba.vx !== bb.vx) typeFout++;
      if (sa > 0 && sa < 1) { vergeleken++; maxDx = Math.max(maxDx, Math.abs(a.xRuw(ba, ta) - b.xRuw(bb, tb))); maxDy = Math.max(maxDy, Math.abs(a.yOp(ba, ta) - b.yOp(bb, tb)));
        const tb2 = bb.t0 + sa * b.Tc;                                           // zelfde punt van de vlucht: de baan zelf moet exact gelijk zijn
        maxBaan = Math.max(maxBaan, Math.abs(a.xRuw(ba, ta) - b.xRuw(bb, tb2)), Math.abs(a.yOp(ba, ta) - b.yOp(bb, tb2))); }
    }
    if (a.fase === "einde" && b.fase === "einde") { if (klaarOp == null) klaarOp = w.g; if (w.g > klaarOp + 12) break; } else klaarOp = null;
  }
  const sa = A.kern.score, sb = B.kern.score, sync = w.sync.filter(x => !x.laat).map(x => Math.abs(x.fout) * 1000);
  return { kanaal, zaad, klaar: klaarOp != null, duur: klaarOp, standA: `${sa.A}-${sa.B}`, standB: `${sb.A}-${sb.B}`, gelijk: sa.A === sb.A && sa.B === sb.B, maxDx, maxDy, maxBaan, vergeleken, typeFout,
    syncMs: K.mediaan(sync), syncMax: Math.max(0, ...sync), botsingen: w.botsingen(), ...tel };
}
const snel = process.argv[2] === "snel";
const lijst = snel ? [["perfect", 1], ["normaal", 2], ["slecht", 3]] : [["perfect", 1], ["perfect", 11], ["perfect", 21], ["normaal", 2], ["normaal", 12], ["normaal", 22], ["slecht", 3], ["slecht", 13], ["slecht", 23]];
console.log(`3. ${lijst.length} hele potjes (computer tegen computer, door de gesimuleerde lucht)`);
const tot = {};
for (const [kanaal, zaad] of lijst) {
  const t0 = Date.now(), r = potje(kanaal, zaad);
  ok(r.klaar, `${kanaal}/${zaad}: potje uitgespeeld`);
  ok(r.gelijk, `${kanaal}/${zaad}: eindstand gelijk op beide telefoons (A ziet ${r.standA}, B ziet ${r.standB})`);
  ok(r.typeFout === 0, `${kanaal}/${zaad}: soort bal (effect, snelheid, goud) gelijk op beide telefoons`);
  ok(r.maxBaan < 1e-9, `${kanaal}/${zaad}: de baan is op beide telefoons exact dezelfde (verschil ${r.maxBaan})`);
  // op hetzelfde klokmoment: alleen de fout in het teruggerekende raakmoment (enkele ms, soms tientallen) × de balsnelheid
  ok(r.maxDx < 0.09 && r.maxDy < 0.04, `${kanaal}/${zaad}: bal op hetzelfde moment op dezelfde plek (max verschil x ${r.maxDx.toFixed(4)}, y ${r.maxDy.toFixed(4)})`);
  // met verlies kunnen twee telefoons die elkaar even niet horen tegelijk opnieuw serveren (dat deed de eerste versie ook)
  ok(kanaal === "perfect" ? r.botsingen === 0 : r.botsingen <= 3, `${kanaal}/${zaad}: geen (perfect) of hooguit een paar botsende uitzendingen (${r.botsingen})`);
  console.log(`   ${kanaal.padEnd(7)} zaad ${String(zaad).padStart(2)}: ${r.klaar ? "uitgespeeld in " + r.duur.toFixed(0) + " s" : "NIET uitgespeeld"}, stand ${r.standA}${r.gelijk ? "" : " ≠ " + r.standB}, ${r.raak} slagen (langste rally ${r.langste}), effect ${r.effect}, vuurbal ${r.vuur}, goud ${r.goud} (dubbel geteld ${r.dubbel}), vonken ${r.vonk}/rood ${r.bom}, kwijt ${r.kwijt}, laat ${r.laat}, botsingen ${r.botsingen}, baan exact gelijk (${r.maxBaan.toExponential(1)}), op hetzelfde moment max x ${r.maxDx.toFixed(3)} y ${r.maxDy.toFixed(3)} veldbreedte (${r.vergeleken} metingen), raakmoment ${r.syncMs.toFixed(1)} ms (max ${r.syncMax.toFixed(0)})  [${((Date.now() - t0) / 1000).toFixed(0)} s rekenen]`);
  for (const k of ["raak", "effect", "vuur", "goud", "dubbel", "vonk", "bom", "kwijt", "laat"]) tot[k] = (tot[k] || 0) + r[k];
}
ok(tot.effect > 0 && tot.vuur > 0 && tot.goud > 0 && tot.vonk > 0 && tot.bom > 0, "alle nieuwe dingen zijn voorgekomen (effect, vuurbal, gouden bal, vonken, rode vonken)");
console.log(`   totaal: ${JSON.stringify(tot)}`);
console.log(fouten ? `\n${fouten} FOUT(EN)` : "\nAlles goed.");
process.exit(fouten ? 1 : 0);
