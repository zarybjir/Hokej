# Hokej '98 – pokyny pro Claude

Arkádový 3D hokej v prohlížeči (Three.js, WebGL, Gamepad API). Bez build kroku a bez npm.
Cíl: Steam Deck / Legion Go S (SteamOS, Chromium v kiosku), funguje i na mobilu (dotyk).

## Jak pracovat (šetři kód i tokeny)

1. **Než něco napíšeš, najdi, jestli to už neexistuje.** Grepni název nebo podobnou funkci.
   Pomocné funkce jsou v `js/util.js` (`clamp`, `lerp`, `rand`, `pick`, `angDiff`, `mulberry32`,
   `segDist`, `rinkContact`…), týmy a soupisky v `js/data.js` (`buildRoster`, `teamRatings`, `natOf`).
2. **Nejmenší změna, která funguje.** Žádné refaktory, přejmenovávání ani „úklid“, o které nikdo
   nežádal. Nepřidávej abstrakce pro jedno použití.
3. **Žádné nové závislosti ani build nástroje.** Hra musí běžet offline jen ze složky repa.
4. **Nečti celé velké soubory.** `js/render3d.js`, `js/career.js`, `js/app.js` a soubory `js/game*.js`
   jsou velké – grepni název metody a čti jen okolí (Read s offset/limit). Herní logika je rozdělená
   podle oblastí (viz Struktura), otevři jen soubor, kterého se změna týká.
5. **Nikdy nečti** `lib/` (přibalené Three.js), `models/*.glb`, `models/player.glb.b64.txt`
   ani `sounds/` – jsou to binárky nebo cizí kód. Seznam hlášek komentátora je v `sounds/voice/manifest.json`.
6. Když zadání jde udělat jednodušeji, než bylo popsáno, řekni to dřív, než začneš psát.

## Struktura

- `index.html` – jen canvasy a importmap; `js/boot.js` načte Three.js (ES moduly → `window.THREE`,
  `window.PP`…) a pak **klasické skripty v pořadí**:
  `util, data, audio, input, game, game-lines, game-rules, game-actions, game-physics, game-ai, game-flow,
  football, waterpolo, curling, led, render, touch, render3d, players3d, career, club, mgmt, ach, update, app`.
  Skripty nejsou moduly: všechno je globální (`'use strict'`, top-level `const`/`function`).
  Nový soubor = přidat ho do pole `files` v `boot.js` na správné místo.
- `js/game.js` – jádro hry: konstanty (`DIFF`, `PH`), `class Player`, `class Game` (konstruktor, hlavní
  smyčka `update`/`step`, vstupy lidských hráčů a asistence). Zbytek třídy `Game` je v souborech
  `game-*.js`; každý volá `gameMixin(class { … })` a jeho metody se zkopírují na `Game.prototype`:
  - `game-lines.js` – sestavy, střídání formací, odvolání brankáře
  - `game-rules.js` – fauly a vyloučení, zranění, rozhodčí, buly, icing, ofsajd
  - `game-actions.js` – přihrávky, střely, hůl (šťouchnutí, zvednutí), bodyčeky
  - `game-physics.js` – bruslení a srážky, brankáři, puk
  - `game-ai.js` – AI (`teamThink`, `aiSkater`, `aiCarrier`), tlak v pásmu, souboje u mantinelu; obrana: `t.presser` couvá a u modré vystoupí proti nosiči (`eng`), `t.safety` drží prostor před brankou
  - `game-flow.js` – přerušení, góly, třetiny, rolba, trestné střílení, nájezdy, stav ledu
  Nová metoda `Game` patří do souboru podle oblasti, ne do `game.js`.
- Fotbal a vodní pólo byly ze hry odstraněny (`football.js`, `waterpolo.js`, jejich testy a obrázky). V `game.js`, `render3d.js` a `players3d.js`
  po nich zůstaly větve za `this.fb` / `SPORT` / `fbOn` (trávník, míč, počasí, běh `poseFoot`) – nevolají se; `poseFoot` dál používá curling.
- `js/curling.js` – `class Curling` stojí samostatně (není to `Game`), pro `App`, `R` a `G3` jen nabízí stejné
  rozhraní (`teams`, `all`, `puck` jako cíl kamery, `state`, `update`, `confirm`); pozná se podle `g.curl`.
  Fyzika kamene je v `curlStep`, konstanty v `CURL`. Kreslí ho `R.drawCurling` a `G3.paintCurl`/`buildStones`.
- `js/app.js` – objekt `App`: obrazovky, menu, nastavení, hlavní smyčka (start na konci souboru).
- `js/career.js` – objekt `Career`: liga, pohár, play-off, přestupy, smlouvy, draft, vývoj; obrazovky kariéry od sekce „obrazovky kariéry“.
- `js/club.js` – klub mezi zápasy (rozšiřuje `Career`): `c.club` (fanoušci, vstupné, sponzor, vylepšení, akce, událost), u hráčů `mor`/`fat`/`lead`;
  `clubRound` po každém kole, `formOf` násobí atributy v `rosterFor`, události v `CLUB_EV`, obrázky podle `CLUB_GFX` z `gfx/career/`.
- `js/mgmt.js` – vedení klubu (rozšiřuje `Career`): `c.job` (cíl sezóny, důvěra, pověst; `jobStart`/`jobEnd`, nabídky a `changeClub`), ocenění a rekordy (`c.aw`, `c.rec`),
  skauting draftu (`fogInit`, `fogR`, `scout`), sehranost formací (`chem` u hráčů, `mgmtRound` po každém kole), styl hry (`PLAY_STYLES`, `styleFx`), rivalové (`rivalOf`).
  Druhá část souboru: úkol vedení na zápas (`task`, `taskEnd`), uzávěrka přestupů (`c.trade`, `tradeOffer`, `c.pk` = komu patří čí výběr v draftu),
  mistrovství světa (`c.nat`, `NATIONS`, `natRoster`, `natPlay`; zápas s vlastními týmy přes `cfg.defs` v `Game`), `poWins`. Ruční pomoc brankáři: `cfg.gkManual` (`goalie.hIn`).
- `js/render3d.js` – `G3`: Three.js scéna, kluziště, kamera (`ZOOMS`), grafika (`GFX`). Stadion pod otevřeným nebem: `cfg.outdoor` → `G3.setOutdoor`/`buildOutdoor` (v kariéře `c.out`, `Career.isOut`).
- `js/players3d.js` – 3D modely hráčů, výstroj, IK a procedurální animace.
  Modely a pohyb jsou na přání autora vrácené na verzi 2.38; přepracování z 2.39–2.72 jsou jen v historii gitu. Od 2.74 jsou na tomto základu jen dílčí opravy v `poseSkater`:
  stálá délka hole (`STICK`), úchop oběma rukama (`holdStick`: sevřená rukavice `models/glove.bin` → `G3.grip`, osa násady v dlani je `GRIP`; vzniká v `tools/wear.py glove`; manžeta visí na předloktí, otevřenou ruku postavy pod rukavicí zahazuje shader přes `uGrip` – ruce kontroluj zblízka a s barevnými rukavicemi, na černých chyby splývají), `settle` (místo skoku plynulé doznění), `ground` (brusle na ledě), smyk (`sStop`), pohled za pukem (`lkY`), tělo o stopu (s pukem o 2,4 stopy) vzad za bodem hry (`cBk`), lidské délky končetin (`ARM`, `UARM`, `THIGH`, `SHIN` v konstruktoru `HModel`), vzpřímenější postoj po nasnímaném cyklu a výkrok při dohmatu střely (`sfw`). Držení hole: horní ruka před břichem (ne venku u boku), spodní o `HOLD` (1,7 stopy, asi 28 % výšky postavy) níž u kolena – když na hůl nedosáhne, skloní se za ní rameno a trup, ruka nesmí vyjet nahoru (`mez` v `tests/browser.js`); stojící hráč bez puku je narovnaný, čepel nad ledem, spodní paže natažená (`sSt`), občas hůl napříč na stehnech (`sRt`) nebo opřená o nohy v předklonu (`sRk`), stejně čekají křídla a obránci na buly (`foW`), hůl šikmo přes tělo, čepel na straně spodní ruky. Obě ruce drží hůl **seshora** a rukavice pokračuje **rovně za předloktím** (`holdStick`; zápěstí běžně do 25°): dlaň se nenatáčí zvlášť, sklon se řídí loktem (`low`: spodní předloktí strmě shora; horní loket venku a mírně vzadu, ne přitisknutý k tělu, a při jízdě nikdy nad rukou – jinak jde předloktí podél hole a ruka se přetočí). Vynucené natočení dlaně zápěstí láme (chyba 2.80). Rukavici při načtení zvětší `G3` (vycpaný hřbet, široká manžeta, která jde z poloviny s rukou). Hlídají to `over` a `wrist` v `tests/browser.js`. Násada v modelu leží vedle osy, srovnává ji `placeFull`. Změny vždy porovnej s videem skutečných hráčů ze stejného úhlu (např. archive.org, trénink ženského týmu USA 2014), ne jen čísly z testu.
- `js/render.js` – 2D vrstva (HUD, menu, popisky); `js/led.js` – LED font a displej.
- `js/audio.js` – `Sfx` (WebAudio syntéza) + skládání komentáře z MP3.
- `js/input.js` – gamepady + klávesnice, mapování; `js/touch.js` – dotykové ovládání.
- `js/ach.js` – úspěchy; `js/update.js` – kontrola/instalace aktualizací přes `server.py`.
- `server.py` + `hokej.sh` – lokální server (port 47098) a spouštěč pro SteamOS, aktualizace z GitHubu.
- `tools/gen_voice.py` – hlášky komentátora (Piper TTS); generuje jen chybějící, s `all` všechny. Příběh zápasu v kariéře: `STORY` a `Career.matchStory` v `mgmt.js` → `cfg.story`, `Game.queueStory`/`tellStory`.
  Záběry na stadion (úvod, přestávky): `g.tourOn`, `G3.tourCam`.
- `tools/bake_moves.js` – převod klipů motion capture na `models/moves.json` (dráhy chodidel, rukou a pánve
  pro běh, klus a kop; používá je `HModel.poseFoot`, klouby dopočítá IK). Počasí ve fotbale: `Football.groundFx`,
  `G3.syncWeather`. `node tools/bake_moves.js <složka> clips` → `models/clips.json` (oslavy, horní polovina těla,
  hraje je `HModel.clipState`). `… swing` / `… falls uthana` → křivky trupu pro střelu, přihrávku, bodyček a smyk (`moves.json` → shot/pass/check/stop) a pád dopředu z klipů Uthana Text to Motion (Scenario, kostra UE5 Manny; bruslení z Uthany se nepoužívá – klip je v rychlosti chůze; pád se přenáší na herní kostru přes rozdíl od základní pózy). `… skatecap` → `models/skate.json` (jeden cyklus bruslení celého těla z videa skutečného hráče přes Cartwheel Video to Motion; hraje `HModel.poseSkater` přes `G3.skcap`; `… skatecap cruise` přidá cyklus ustálené jízdy (už se nehraje, odrážela v něm jen levá noha), `… skateturn` drženou pózu ostré zatáčky a její zrcadlo). `… falls` → `models/falls.json` (pád dopředu/dozadu + vstávání, celé tělo a pánev; hraje `HModel.playFall`). 3D tráva: `G3.buildGrass`/`syncGrass` (instancované trsy, počet v `GFX.grass`), výška po buňkách
  v `Football.grass`; sekání o poločase je rolba (`updateZamboni`) s traktůrkem `G3.buildMower`.
- `tools/hrac.html` – prohlížeč hráče mimo hru (otáčení, přiblížení, scény, krokování, barevné rukavice, úhly zápěstí, fotka vedle modelu; `http://127.0.0.1:47098/tools/hrac.html`).
  `node tools/hrac.js <výstup.png> <scéna> [úhly] [snímky] [ruce|telo]` z něj udělá arch snímků a vypíše úhly. **Držení hole a postoj kontroluj tady vedle fotky skutečného hráče**, ne ze hry.
- `tools/styly.js` – vyváženost hry: bot hraje za člověka jedním stylem (`node tools/styly.js straight|dodge|klicka|combo|cpu [obtížnost] [seed] [zápasů]`). Po zásahu do obrany, brankáře nebo přihrávek ověř, že jízda rovně (`straight`) není lepší než kombinace (`combo`); měř aspoň 5 zápasů a víc seedů, výsledky dost kolísají.
- `tools/video.js` – krátké MP4 video animace ke kontrole pohybu (`node tools/video.js fall|check|scrum|shot|skate <výstup.mp4> [s]`,
  běží server, potřebuje ffmpeg); vedle uloží i kontaktní arch `-arch.png`.
- `tools/gear.py` – brusle pro hru v Blenderu (`blender -b -P tools/gear.py -- models/gear.glb [náhled] -- tools/src/skate-trellis.glb`):
  vygenerovaná bota se uřízne pod podrážkou, zmenší a doplní držákem a nožem; ve hře `G3.loadBase` → `hgeo.skBoot/skHolder/skRunner`.
- `tools/kit.py` – helma s mřížkou, rukavice a maska z Meshy (`blender -b -P tools/kit.py -- models/kit.glb <složka se zdroji>`):
  zdroje se do repa nedávají; ve hře `hgeo.kit_*`, barva týmu přes `G3.kitMat`. Meshy API klíč je v prostředí (proxy).
- `tools/props.py` – lapačka a hokejky z Meshy (branka a rolba zůstávají z kódu) (image-to-3D z obrázků z Gemini) → `models/props.glb`;
  ve hře `G3.loadBase` (`hgeo.kit_catcher/kit_gstick/kit_pstick`), hokejku klade `HModel.placeFull`.
- `tools/heads.py` – hlavy hráčů z Meshy (image-to-3D z portrétů z Gemini; `blender -b -P tools/heads.py -- models/heads.glb <složka se zdroji> [náhled]`):
  bustu uřízne v krku a posadí na místo hlavy postavy; ve hře `G3.loadBase` → `G3.pheads`, `HModel` ji připne ke kosti hlavy a shader původní hlavu zahodí (`uHead`).
  Kterou hlavu hráč dostane, určuje `faceOf` v `data.js`; bez `heads.glb` se použije plochá tvář z atlasu `gfx/faces.jpg` (10×8).
- `tests/` – automatické testy (`run.js` logika v Node, `browser.js` Playwright, `lib.js` zavaděč).

Souřadnice hry: x podél kluziště, y napříč, z nahoru, jednotky **stopy**; render3d je převádí na three.js (x, z, −y).

## Ukládání (localStorage)

Klíče: `hokej98-cup` (fotbalový pohár, objekt `Cup` ve `football.js`), `hokej98` (Settings), `hokej98-career2` (kariéra), `hokej98-ach` (úspěchy), `TeamNames.KEY`.
Při změně formátu uložených dat zachovej zpětnou kompatibilitu (doplň chybějící pole výchozí hodnotou),
ať hráčům nezmizí rozehraná kariéra. Čtení vždy v `try/catch`, zápis přes `Store.put` (`util.js`) – ukládá i zálohu na disk přes `server.py` (`/api/save`), chybějící data obnoví `boot.js`.

## Spuštění a ověření

- `python3 server.py 47098` a otevřít `http://127.0.0.1:47098/index.html` (z `file://` se skripty nenačtou).
- **Po každé změně herní logiky spusť `node tests/run.js`** (asi 20 s, bez prohlížeče a bez npm): zápasy
  počítač × počítač s kontrolou rozumných čísel, prodloužení, nájezdy, odvolání brankáře, trestné
  střílení, trénink, icing, ofsajd, šťouchnutí, mapování ovladače, kariéra a starší uložené pozice.
  Jeden test pustíš filtrem: `node tests/run.js nájezdy`.
- Po změně menu, vykreslování nebo vstupu spusť i `node tests/browser.js` (potřebuje Playwright
  s Chromiem; načte hru, projde obrazovky a odehraje zápas s náhodným ovládáním, hlídá chyby v konzoli).
- **Když opravíš chybu nebo přidáš pravidlo, přidej k tomu test** do `tests/run.js`, ať se chyba nevrátí.
  Testy používají pevný seed náhody (`tests/lib.js`), takže jsou opakovatelné.
- Syntaxi rychle zkontroluješ `node --check js/<soubor>.js`.

## Vydání verze

- Při vydání zvyš `build` a `version` ve `version.json`, nastav `date` a do `notes` dej 2–4 krátké
  české body. Podle toho hra nabízí aktualizaci (větev `main`).
- Commit ve stylu `1.44: krátký popis změn`.
- Když přibude nebo se změní funkce viditelná pro hráče, uprav i `README.md` (je česky).

## Styl

- Texty ve hře, komentáře v kódu, README i commity česky.
- Drž se stávajícího stylu: krátké názvy, kompaktní kód, sekce oddělené `// ---------- název ----------`.
