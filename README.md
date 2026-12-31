# Hokej '98

Arkádový hokej ve stylu her z konce 90. let v plném 3D (WebGL / Three.js): lesklý led se zrcadlením,
plexisklo s odlesky, hráči jako 3D modely s kostrou v hokejové výstroji (dres se jménem a číslem,
helma s plexi štítem, rukavice, brusle, brankářské betony a maska) animovaní inverzní kinematikou,
stíny, tribuny plné diváků a LED pás.
Každý tým má 3 formace (centr, 2 křídla, 2 obránci) a 2 brankáře. Hráči mají atributy **síla**
(bodyčeky, krytí puku, tvrdost střely), **rychlost**, **přesnost** (střely, přihrávky) a **stamina**
(jak rychle se unaví); brankáři reflexy. Na ledě se hráči unavují, unavení jsou pomalejší a méně
přesní, na střídačce se zotaví. Formace se střídají za běhu (hráči dojedou ke dvířkům střídačky)
nebo při přerušení — automaticky, nebo ručně tlačítkem **LB**. Na ledě jsou rozhodčí (hlavní
s oranžovými pásky a dva čároví), kteří vhazují a signalizují. Čísla jsou na zádech, ramenou
a helmě, nad hráčem s pukem je jmenovka.

**Fauly a vyloučení:** rozhodčí trestá hákování (šťouchnutí zezadu), podrážení (hůl do nohou místo
do puku), sekání (šťouchnutí do hráče bez puku), napadení zezadu, narážení na mantinel, bránění ve hře
(bodyček do hráče bez puku) a hrubost. Když má faulovaný tým puk, je vyloučení **odložené** — rozhodčí
zvedne ruku a píská, až se puku dotkne faulující tým (gól v té chvíli vyloučení ruší). Vyloučený hráč jde
na trestnou lavici a tým hraje v oslabení (5 na 4, nejvýš 5 na 3); gól v přesilovce trest ukončí.
Délka trestu „2 minuty“ se přepočítává podle délky třetiny (u 3min třetin 25 s, u 20min třetin 2 min).
Fauly lze vypnout v menu *Exhibice* nebo v Nastavení.
**Zranění:** po faulu (nejčastěji po napadení zezadu a narážení na mantinel) nebo při velkém
vyčerpání (hráč s téměř prázdnou energií si natáhne sval) se hráč může zranit — zůstane ležet,
rozhodčí přeruší hru, až má puk jeho tým, a hráč zápas nedohraje; za něj nastupuje hráč na stejném
postu z jiné formace. Zranění lze vypnout v Nastavení.
HUD je ve stylu bílého bodového LED displeje jako na stadionu; ovládaný hráč má pod sebou
na ledě rozsegmentovaný kruh ve své barvě (1P žlutá, 2P tyrkysová).
Pohled seshora (kluziště na výšku, scrolluje se nahoru/dolů; v Nastavení lze přepnout na TV kameru
z boku) s nastavitelným zoomem. Příklepy, golfáky z první,
bodyčeky, varhany, houkačka, záznam gólu a tři hvězdy zápasu. Pro 1–2 hráče (až 4)
proti počítači nebo proti sobě, i ve spolupráci.

Běží v prohlížeči (WebGL + Gamepad API), bez instalace čehokoli dalšího — Three.js je přibalené
ve složce `lib/`, takže hra funguje i offline.
**Vyváženost:** atributy hráčů, hmotnost, stav ledu i únava mají jen mírný vliv — rozhoduje
šikovnost. Se slabší sestavou to má hráč těžší, ale šikovnější hráč vyhraje (počítač proti počítači
vyhrává tým o 10 bodů silnější zhruba ve 2 zápasech ze 3, s rozdílem necelého gólu).

**Obtížnost a asistence:** obtížnosti Dětská / Lehká / Normální / Těžká / Legenda, k tomu **rychlost hry**
(70–125 %) a **asistence pro každého hráče zvlášť** (Nastavení → Hra, nebo tlačítkem **Y** na obrazovce
výběru ovladačů): *Částečná* přepíná na hráče u puku a zpřesní střely, *Plná (děti)* navíc sama napadá
soupeře s pukem, když hráč nedrží páčku, sama míří do volného rohu, snadněji sebere puk a vyhraje buly.
Obtížnost *Dětská* (pomalý a mírný soupeř, silnější vlastní brankář) zapne plnou asistenci oběma hráčům.

**Reakce počítače:** hráči počítače reagují se zpožděním podle obtížnosti (Legenda 0,05 s, Těžká 0,10 s,
Normální 0,14 s, Lehká 0,20 s, Dětská 0,32 s); klička je zmate na další zlomek sekundy.

**Bruslení a souboje:** hráči počítače se vracejí obloukem místo brzdění a otáčení na místě; bruslení má setrvačnost: v rychlosti se zatáčí po oblouku (čím rychleji,
tím širší), proti směru jízdy hráč brzdí smykem, z místa se rozjíždí přímo; obratnější hráč (rychlost
a přesnost) brzdí, zrychluje a zatáčí o kousek lépe. Hráči se dostanou do skutečného kontaktu
(rameno na rameno); srážky a bodyčeky jsou cítit — **vibrace ovladače** (Nastavení → Zvuk) a lehký
**otřes obrazu** (Nastavení → Obraz), obojí jde vypnout. K zemi pošle soupeře jen tvrdý bodyček, po slabším ho jen odstrčíš
(a někdy mu vyrazíš puk), těžší hráč náraz často ustojí.

**Taktika formací:** v pauze (START → *Taktika formací*) nastavíš každé lajně taktiku a platí hned:
*obranná* (útočníci se vracejí, nenapadá se hluboko, víc blokovaných střel, šetří síly – méně gólů na obou
stranách), *vyvážená*, *útočná* (napadání ve dvou, obránci u modré – víc gólů, ale i víc protiútoků, víc
únavy). Počítač volí taktiku podle povahy klubu. V Nastavení → Hra je i **agresivita soupeře**
(nízká / normální / vysoká) a **ofsajd** (pravidlo jde vypnout; počítač ho dodržuje – drží se před modrou
a nenahrává do pásma na hráče, kteří tam už stojí) a **zakázané uvolnění** (odložený icing: puk vyhozený zpoza červené
čáry přes brankovou čáru soupeře → čárový rozhodčí zvedne ruku („ICING?") a píská se, až když se puku
dotkne bránící hráč v poli; dotkne-li se ho dřív útočník provinilého týmu nebo brankář, icing se ruší.
Pak vhazování u vlastní branky a provinilý tým nesmí střídat; v oslabení je vyhození povolené; počítač
z vlastní poloviny nenahazuje). Icing jde přepnout na **okamžitý** (píská se hned) nebo vypnout.

**Prodloužení a nájezdy:** při remíze po 3. třetině se hraje prodloužení na první gól — **3 na 3**
(vyloučení soupeře = 4 na 3), 5 na 5, nebo žádné. Když nerozhodne, jedou se **nájezdy** (3 série, pak
náhlá smrt). Při nájezdu řídíš střelce (páčka, X střela, B klička); když bráníš, řídíš brankáře
(páčka = postavení, vyjetí proti střelci, X = vypíchnutí puku). Vše v Nastavení → Hra.

**Trestné střílení:** faul zezadu (napadení, hákování, podrážení, sekání) na hráče v samostatném
úniku znamená trestné střílení místo vyloučení. Řídíš střelce, nebo brankáře jako u nájezdů.

**Střely a buly:** střela „přes tělo" na straně bez hole je **bekhend** (slabší a méně přesná, ale zblízka
zaskočí brankáře). Na buly rozhoduje načasování: rozhodčí hodí puk pokaždé jinak brzy, platí jen první stisk A a předčasný škodí (hra ukáže PŘESNĚ / POZDĚ / MOC BRZY); páčka k soupeřově brance při stisku = vyhrát puk dopředu
na střelu. Vyrovnané buly občas skončí **vázáním** a volným pukem. Domácí mají **poslední střídání**:
počítač jako domácí pošle proti tvé 1. formaci svou nejlepší.

**X-faktory a forma:** nejlepší hráči (atribut 88+, brankář 84+) mají jednu mírnou schopnost
(★ ostrostřelec, tvůrce hry, silák, rychlík, zeď). Forma (▲▼) mění výkon o ±2 %; v kariéře ji
zvedají body v zápasech.

**Vyloučení:** vyloučený hráč dojede k dvířkům trestné lavice a po odpykání trestu sám vyjede zpět na led.

**Strkanice:** po odpískání (hlavně po zakrytém puku a po faulu) se občas dva až čtyři soupeři u puku chytnou za dresy a pár vteřin se přetlačují (pohyb horní poloviny těla je z nahrávky přetahování dvou lidí, CMU 22_17), než dojde na vhazování.

Při tvrdém nárazu hráče nebo puku do mantinelu se plexisklo v místě zásahu rozkmitá. Vypíchnutí (B) hráč dělá jednou rukou s nataženou holí.

**Hůl a kontakt:** šťouchnutí (B) a zvednutí hole (LB + B) míří na puk, pokud je před tebou, a zásah
se vyhodnotí až ve chvíli, kdy čepel doopravdy dorazí — puk vypíchneš, jen když na něj hůl dosáhne.
Hákování, podražení a sekání se pískají jen tehdy, když hůl zasáhne tělo soupeře. Při příklepu puk
leží na místě a odletí až při úderu hole.

**Zlomená hůl:** při tvrdém příklepu může prasknout hokejka (asi jednou za tři zápasy). Puk jen
odskočí a hráč je 6 s bez hole: nemůže sebrat puk ani šťouchat, bodyček mu zůstává.

**Střídání s pukem:** když se střídá formace a ty vedeš puk, hráč zůstává tvůj, dokud nepřihraješ
nebo o puk nepřijdeš. Těsně po střele nebo přihrávce se X nepočítá jako bodyček.

**Odebírání puku:** proti počítači má tvoje hůl o něco delší dosah a šťouchnutí i střet tělem vyšší
šanci na zisk puku — nejvíc na Dětské a Lehké, na Normální znatelně, na Legendu vůbec. Počítač tuhle
pomoc nemá.

**Jak překonat obranu:** obránce couvá s odstupem, u modré čáry proti tobě vystoupí a jde do souboje; za ním drží
prostor před brankou poslední obránce. Připravený brankář má střelu z jízdy většinou jistou. Rozhodí ho přihrávka napříč,
střela z první, klička a dorážka spoluhráče. Povedená klička obránce nachytá a chvíli mu trvá, než se rozjede; nejde ale
mačkat pořád dokola (další až po 1,5 s). Čistě vypíchnutý puk obvykle zůstane na holi toho, kdo ho sebral.
Brankář puk přikryje jen pod tlakem, jinak ho hned rozehraje.

**Odezva a cit v ovládání:** tvrdý hit, tyčka a těžký zákrok na okamžik zastaví hru a trhnou kamerou
(vypneš s otřesy obrazu), gól padá zpomaleně, za rychlým pukem je stopa. Nad hráčem, který napřahuje,
je ukazatel síly střely. Střela se míří páčkou plynule (do stran, k brance nahoru, od branky po ledě).
Stisk X nebo A těsně před dopadem přihrávky na hůl dá přesnější a tvrdší střelu či přihrávku z první
(„PŘESNĚ!"). **Sprint** je zásoba na 2,5 s, která se sama dobíjí (modrý ukazatel vedle energie).
Páčka proti směru jízdy udělá ostré zastavení a rychlý výpad novým směrem.

**Soupeř s povahou:** každý tým má herní styl (tvrdá hra, kombinace, obrana a brejky, útok) – je vidět
na kartě týmu. Hvězdy hrají podle svého typu (ostrostřelec pálí z první, silák dohrává, rychlík jede do
brejku). Počítač pod tlakem kazí přihrávky, při prohře ve třetí třetině riskuje, těsné vedení brání
a po tvrdém hitu na svého hráče to chvíli vrací. **Momentum** (proužek pod zkratkou týmu) roste po gólu,
hitech a zákrocích; tým na vlně je nepatrně rychlejší a jeho brankář jistější. Při přerušení se přehraje
záznam tvrdého hitu, zákroku nebo tyčky a komentátor hlásí hattrick, vyrovnání či poslední minutu.

**Nastavení v zápase:** v pauze (START → *Nastavení*) je celé menu nastavení – obraz, zvuk, ovládání i pravidla. Ofsajd, icing,
vyloučení, zranění, střídání, pomoc brankáři a agresivita soupeře a obtížnost platí hned; délka třetiny, tempo a setrvačnost
až od příštího zápasu.

**Statistiky zápasu:** v pauze nebo na konci zápasu (Y) — mapa střel obou týmů, čas na ledě, +/−,
střely, úspěšnost na buly, zblokované střely, přesilovky.

**Odvolání brankáře:** počítač odvolá brankáře na konci zápasu, když prohrává o 1–2 góly, a při
odloženém vyloučení soupeře. Ty v pauze zvolíš *ODVOLAT BRANKÁŘE* (a *VRÁTIT BRANKÁŘE*): brankář dojede
na střídačku a naskočí šestý hráč. Hráč s volnou dráhou střílí do prázdné branky i z dálky.

**Hra u branky a u mantinelu:** po střele najíždí centr na dorážku, spoluhráč před brankou může střelu
**tečovat**, hráči v dráze střely dělají brankáři **clonu**. Volný puk u mantinelu znamená **souboj**
(rozhoduje síla, hmotnost a únava; mačkáním X/B pomůžeš). Hráč s pukem ho kryje tělem. Počítač
nahazuje puk po mantinelu a předvídá, kam puk objede (obránce mu jede naproti za branku).
Spoluhráči se nabízejí do volných míst, kam vede průchozí přihrávka. **Přihrávky** podle atributu
PŘE: šikovnější hráč přesněji nahraje do běhu, naslepo za záda a na dálku. **Tlak v pásmu:** když
tým dlouho drží puk v útočném pásmu, bránící hráči se rychleji unavují.

**Režimy:** *Exhibice* (5 na 5 nebo **3 na 3**), *Kariéra*, *Trénink* (střelba a přihrávky bez soupeřů,
přesilovka 5 na 4, bránění v oslabení, buly s měřením reakce, nájezdy jako střelec nebo brankář) a *Výzvy* — 24 úspěchů (hattrick, čisté konto,
obrat, gól v oslabení, nájezdy, mistr ligy…), ukládají se v zařízení.

**Brankáři:** střelu čtou předem (jdou k ledu nebo zvedají ruku na správnou stranu, lepší brankář dřív). Lapačka
puk většinou chytí, střelu do těla brankář často přikryje, beton a vyrážečka ho odklízejí do rohu; horší brankář
častěji vyrazí puk před sebe. Překonaný brankář se po střele natáhne, ale nedosáhne.

**Hráči počítače:** drží si rozestupy, couvají čelem k puku, přihrávce jedou naproti a obránci od modré napřahují
ke golfáku, když mají prostor.
V útočném pásmu jedno křídlo cloní před brankou. V oslabení tým drží čtverec, nevyjíždí k modré a puk vyhazuje přes celé kluziště.

**Fyzika:** každý hráč má výšku a hmotnost (72–107 kg podle síly, obránci a brankáři jsou těžší;
vidíš je na soupisce). Těžší hráč pomaleji zrychluje, ale v soubojích rozhoduje hybnost —
rozjetý těžký hráč lehčího srazí, lehčí do těžkého často jen narazí (*ustál to*) nebo se sám odrazí,
a těžšímu se hůř bere puk. Vyšší hráč má delší dosah hokejkou (asi ±8 %): dál dosáhne při šťouchnutí holí, dřív
sebere volný puk a vede ho dál od těla; ve hře je i o kousek větší. **Stav ledu** se během třetiny zhoršuje tam, kde se jezdí (nejvíc při
prudkém brzdění): rozbrušený led se sněhem brzdí puk i bruslaře, puk na něm poskakuje a mění
směr a při kličkování může odskočit z hokejky. Stav ledu je vidět na stopách bruslí a v procentech
v přestávce; rolba led obnoví (ruční rolba jen tam, kudy projedeš).

**Týmy:** 32 týmů z měst NHL ve skutečných barvách, rozdělených do Východní a Západní konference
a čtyř divizí. Přezdívky, znaky i hráči jsou vlastní (oficiální názvy a loga NHL jsou chráněné
ochrannými známkami). V Nastavení → *Vlastní názvy týmů* si můžeš města, přezdívky a zkratky přepsat
podle sebe — uloží se v tvém prohlížeči.

**Záloha:** kariéra, nastavení, výzvy a názvy týmů se při hraní přes `hokej.sh` ukládají i na disk
(`~/.local/share/hokej98-saves`). Když prohlížeč svá data ztratí, hra si je při startu vezme odsud.

**Dresy:** domácí v klubové barvě, hosté v bílé; každý tým má svůj styl pruhů (lem dresu, rukávy,
štulpny), sedlo s lemovkou, výstřih se šněrováním, znak na prsou, jméno a číslo s dvojitým obrysem
na zádech, čísla na ramenou a helmě, znak na helmě a boční pruh na kalhotách.

**Grafika (kvalita VYSOKÁ):** bloom (záře světel a branková světla), odrazy podle fotografie skutečné haly (HDRI),
stínování v koutech a mezi hráči (ambient occlusion), měkký stín pod každým hráčem, barevné ladění jako v TV
přenosu, rampy světel nad ledem, které se v ledu odrážejí, stopy bruslí, které se během třetiny
hromadí (o přestávce je smaže rolba), sníh od bruslí, pás škrábanců a vějíř drceného ledu při prudkém brzdění a v ostrých obratech.
Hráči mají objemnější výstroj, v zatáčkách se naklánějí a překládají nohy a po střele dokončí
švih holí. Bruslení je vyladěné podle videí skutečných hráčů: odrazová noha jde po ledě šikmo ven a dozadu
až do napnutí, druhá se vrací pod tělo, tělo se naklání nad opěrnou nohu, délka kroku a předklon rostou
s rychlostí a při prudkém rozjezdu bez puku hráč drží hokejku jednou rukou a máchá pažemi. Jinak ji svírá oběma rukama a hůl má
stálou délku; hlavou sleduje puk. V klidu stojí
vzpřímeně. Postava odpovídá hráči ve výstroji (široká ramena, dres přes pas, objemné kalhoty a chrániče). Střela, přihrávka, bodyček, zastavení smykem a pád dopředu vycházejí
z nasnímaného pohybu (Uthana Text to Motion): nápřah a přetočení trupu, výbuch ramenem, boky napříč
v hlubokém podřepu, pád na břicho a vstávání přes ruce a kolena. Kamera mírně odjede při rychlé akci a přiblíží se v klidné hře.

## Hra tělem a ofsajdy

- Hráči bez puku před modrou čárou včas brzdí a z ofsajdu se hned vracejí, takže zbytečných ofsajdů je výrazně méně.
- Odložený ofsajd: nahozený puk se nepíská hned; hraje se dál, jakmile útočníci vyjedou z pásma. Zahrají-li puk dřív, je ofsajd a případný gól neplatí.
- Obránci se před vlastní brankou opírají do hlídaného útočníka a vytlačují ho ze slotu.
- Hráč s pukem pod tlakem kryje puk tělem (dá ho na odvrácenou stranu), u mantinelu se soupeř častěji dohrává.
- Kamera sleduje puk, ale posune se a odjede tak, aby byl vidět i tvůj hráč. Když je přesto mimo obraz, ukáže k němu šipka na okraji.
- Když máš puk, přerušovaný kroužek (nebo bílá šipka na okraji) ukazuje, komu by teď šla přihrávka.
- Co se tvému hráči povedlo nebo stalo (gól, asistence, souboj, zásah…), se na chvíli ukáže u jeho jména pod kolečkem.

## Tempo akcí

V Nastavení → pravidla je **TEMPO AKCÍ (HOKEJ)**: RYCHLÉ (jako dřív), STŘEDNÍ (výchozí) a KLIDNÉ. Nižší tempo
zpomaluje zatáčení, rozjezd a brzdění, nápřah a švih střely, reakce hráčů a let puku. Nejvyšší rychlost
bruslení zůstává stejná, takže hra není „zpomalený film“, jen je víc času na rozhodnutí.

## Arkádový vliv statistik

V Nastavení → pravidla je přepínač **VLIV STATISTIK HRÁČŮ**. Výchozí MÍRNÝ: atributy hráčů hru jen lehce
ovlivňují a rozhoduje šikovnost. ARKÁDOVÝ (SILNÝ): rozdíly v rychlosti, střele, přesnosti, soubojích, výdrži
a kvalitě brankářů jsou zhruba třikrát větší, takže hvězdy jsou znát a silný tým slabý opravdu přehrává.
Platí v exhibici i v kariéře.

## Přenos a atmosféra

- **Záznam gólu a šancí** běží dvakrát: nejdřív z herní kamery, pak závěr akce pomaleji z druhé kamery –
  střídavě zpoza branky a nízko od mantinelu teleobjektivem.
- **Srovnání týmů** při přerušení: střely, hity, vyhraná vhazování.
- **Diváci** po gólu vyskakují ze sedadel a hala pohasíná do rytmu, při nástupu se světla rozsvěcují.
- **Spolukomentátor:** k anglickému komentáři se přidává druhý hlas s krátkým postřehem po gólu, velkém
  zákroku, faulu a na konci třetiny (podle skóre, střel a toho, kdo se trefil).
- **Zvuky ledu** jsou nahrávky: brusle (hlasitost podle rychlosti hry), škrábnutí při prudkém zabrzdění,
  náraz do mantinelu, tyčka, úder holí, píšťalka a klakson po gólu.
- **Zvuk publika** jsou nahrávky z hal: hukot arény, fanouškovský kotel, který sílí s děním na ledě, a po gólu
  řev a pískot.
- **Oslavy gólu** jsou tři různé podle hráče (plácnutí, radost, mávání), všechny z motion capture.
- **Počítač** hraje přesilovku v rozestavení 1-3-1 (obránce na modré, dva na hrazení, jeden v mezeře,
  jeden clonící před brankou), v oslabení brání těsným čtvercem a obranu posouvá ke straně, ze které
  na něj nejčastěji střílíš.

## Curling

Druhá položka menu. Každý tým má v endu 8 kamenů, hází se střídavě; bod za každý kámen blíž středu
kruhů, než je nejlepší kámen soupeře. Kdo end prohraje, má v dalším výhodu posledního kamene (tečka
u názvu týmu). Počet endů se řídí položkou POČET ENDŮ, při remíze se hraje dodatečný end.

1. **Míření:** levou páčkou posouváš koště skipa (kam má kámen dojet). Y otáčí směr rotace, LB / RB
   ubírá a přidává její sílu – víc rotace znamená ostřejší oblouk. Čárkovaná čára ukazuje dráhu při síle „do domu“.
2. **Síla:** A zastaví běžící ukazatel – STRÁŽ (před kruhy), DO DOMU, VYRAŽENÍ.
3. **Zametání:** po odhodu drž X – kámen dojede dál a méně zatáčí. Ve výřezu domu vpravo nahoře vidíš, kde kámen
   zastaví sám (bílý kruh) a kam ho nejdál dovede zametání (zelená tečka).

**Volná stráž:** soupeřovu stráž (kámen před kruhy) smí vyrazit až 6. kámen endu, jinak se kameny vrátí na místo.
Poslední kámen v 1. endu se losuje. Dva lidé v jednom týmu se v hodech střídají a zametat může kterýkoli z nich.
Počítač si hody zkouší dopředu a vybírá nejlepší; na nižších obtížnostech vybírá hůř a hází méně přesně.

Při hodu počítače můžeš držet A a čekání zrychlit.

Před zápasem si vybíráš **kámen** (počítač hraje klasickým):

| Kámen | Váha | Vyvážení | Tření |
|---|---|---|---|
| Klasický | střední | střední | střední |
| Těžký | vysoká – při nárazu odhodí soupeře dál, ale nejde hodit tak rychle | horší | vyšší |
| Lehký | nízká – rychlejší hody, v nárazu ho soupeř odhodí | lepší | nižší |
| Přesný | střední | nejlepší – nejmenší rozptyl odhodu | nízké – méně rotace, plochý oblouk |
| Drsný | vyšší | nejhorší | nejvyšší – nejvíc rotace, zatáčí hned, ale rotace brzy dojde |

Tření určuje, kolik stupňů rotace kameni dáš (2 až 4), jak silně zatáčí a jak rychle se rotace zastaví.
Curling se vždy hraje z pohledu shora za kamenem (nastavení kamery se ho netýká).

## Legion Go S / Steam Deck (SteamOS)

1. Přepni do **plochy** (Steam → Napájení → Přepnout na plochu).
2. V aplikaci **Discover** nainstaluj **Chromium** (pokud ho ještě nemáš).
3. Stáhni tento repozitář (na GitHubu *Code → Download ZIP*) a rozbal ho třeba do
   `~/Games/hokej`, aby v ní ležel `hokej.sh` a `index.html`.
   Nebo v Konsoli: `git clone https://github.com/zarybjir/Hokej ~/Games/hokej`
4. Souboru `hokej.sh` povol spouštění: pravé tlačítko → *Vlastnosti → Oprávnění → Je spustitelný*
   (nebo v Konsoli `chmod +x ~/Games/hokej/hokej.sh`).
5. Ve Steamu na ploše: **Hry → Přidat hru mimo Steam… → Procházet** → vyber `hokej.sh`
   (v dialogu přepni filtr na *Všechny soubory*) → **Přidat vybrané programy**.
6. Volitelně ji ve vlastnostech přejmenuj na „Hokej '98".
7. Vrať se do **herního režimu** a spusť hru z knihovny (sekce *Mimo Steam*).

**Ovladač:** ve hře zmáčkni tlačítko Steam/Legion → *Nastavení ovladače* a zvol šablonu
**Gamepad** (ne „Webový prohlížeč" — ta mapuje páčku na myš).

**Dva hráči:** Legion Go S má jeden vestavěný ovladač, druhý hráč potřebuje další gamepad
(Bluetooth nebo USB — Xbox, PlayStation, 8BitDo…). Na obrazovce *Výběr ovladačů* si každý
posune svůj ovladač páčkou k týmu: oba na různé strany = proti sobě, oba na stejnou stranu =
spolupráce proti počítači.

**Ukončení:** tlačítko Steam → *Ukončit hru*.

**Aktualizace:** hra si při spuštění sama zjistí, jestli je na GitHubu nová verze, a nainstaluje ji
(potřebuje internet). Ručně: *Nastavení → Aktualizace → Zkontrolovat / Aktualizovat teď*, tam jde
automatika i vypnout. Pokud máš hru nainstalovanou přes `git clone`, aktualizuje se přes `git pull`,
jinak se stáhne ZIP z GitHubu a přepíše soubory hry (uložené kariéry a nastavení zůstanou — jsou
v prohlížeči). **Pokud máš starší verzi hry než 1.19, aktualizuj ji jednou ručně** (znovu stáhni ZIP
nebo `git pull` v Konsoli) — teprve nová verze `hokej.sh` spouští server, který umí aktualizace.

Spouštěč `hokej.sh` spustí lokální server `server.py` (`python3`, je součástí SteamOS) na portu 47098 a
Chromium v režimu kiosku s povoleným zvukem bez kliknutí. Log je v `~/.cache/hokej98.log`.
Najde i Google Chrome, Brave nebo Edge (flatpak), případně Firefox (tam ale zvuk může začít až
po stisku klávesy).

## Na mobilu / tabletu

V menu stačí klepnout na položku; na výběru týmů levá a pravá půlka řádku mění hodnotu. Tlačítka ukazují, co právě
dělají (STŘELA / BODYČEK, v curlingu ZAMETAT…). Palec vytažený daleko za okraj páčky = sprint.

Hra má dotykové ovládání: virtuální páčka vlevo (kdekoli na levé polovině displeje), vpravo tlačítka
A / B / X / Y jako na gamepadu, SPRINT, STŘÍDÁNÍ, ZOOM a pauza. Objeví se po prvním dotyku a zmizí,
jakmile použiješ gamepad nebo klávesnici. Telefon drž na šířku. Na telefonu se automaticky použije
grafika STŘEDNÍ (jde změnit v Nastavení).

## Na počítači

Spusť `./hokej.sh`, nebo ve složce hry `python3 -m http.server 47098` a otevři
<http://127.0.0.1:47098/>. (Přímé otevření `index.html` z disku nefunguje — prohlížeč z `file://`
nenačte JavaScriptové moduly.) Funguje gamepad i klávesnice:

- **Klávesnice 1:** WASD, J = A, K = X, L = B, I = Y, Mezerník = sprint, Esc = pauza
- **Klávesnice 2:** šipky, Num1 = A, Num2 = X, Num3 = B, Num5 = Y, Num0 = sprint, Enter = pauza

## Ovládání (Xbox rozložení)

| | S pukem | Bez puku |
|---|---|---|
| Levá páčka | bruslení | bruslení |
| LT | sprint | sprint |
| A | přihrávka ve směru páčky (páčka dozadu = nechat puk spoluhráči za sebou) | přepnout hráče / „přihraj mi" / A během přihrávky k tobě = přihrávka z první |
| LB + A | přihrávka o mantinel | |
| RT / RB (i X) | střela — ťuknutí = zápěstí, držení = příklep; páčka od branky = placka k ledu | bodyček (vestoje = bokem) |
| LB + RT | švihovka pod víko | lehnout do střely |
| B | klička | šťouchnutí holí |
| LB + B | | zvednout soupeři hokejku |
| Y | lobovaná přihrávka / nahození | přepnout hráče |
| Pravá páčka | vedení puku: do strany, před sebe, k tělu (soupeř na krytý puk hůř dosáhne); rychlé přehození ze strany na stranu = stahovačka (úkrok za pukem) | |
| drž LB | | obranný postoj: hráč se otočí čelem k puku, couvá (pomaleji) a jistěji odebírá puk. Couvání jde v Ovládání přemapovat na jiné tlačítko; krátké ťuknutí LB střídá formaci |
| LB | střídání formace | střídání formace |
| View (Back) | zoom kamery | zoom kamery |
| Menu | pauza | pauza |

- **Střídání:** LB pošle formaci na střídačku, nastoupí nejodpočatější. Energii formací ukazuje
  panel hráče vlevo dole (F1–F3). Počítač střídá vždy sám.
- **Golfák z první:** zmáčkni X, zatímco k tobě letí přihrávka. Funguje i po vlastní přihrávce: přihraj (A), hned zmáčkni střelu (RT nebo X) a spoluhráč střílí z první tam, kam míříš páčkou.
- **Volný puk:** stisk střely (v útočné polovině od modré) nebo přihrávky těsně před sebráním puku se provede hned, jakmile ho máš na holi.
- **Přepínání** vybírá hráče, který bude u puku nejdřív, ne toho, kdo je zrovna nejblíž.
- **Míření:** páčka do strany při vystřelení = levá/pravá tyč (bez míření střílí hráč sám k volnější tyči).
- Páčka vždy odpovídá obrazovce: nahoru = nahoru po ledě. Domácí útočí v 1. a 3. třetině nahoru, ve 2. dolů (hosté naopak).
- **Buly:** zmáčkni A nebo X přesně ve chvíli, kdy puk dopadne na led.

## Rolba

O přestávce mezi třetinami vyjíždí rolba. V Nastavení → *Rolba o přestávce* zvolíš:
- **AUTOMATICKY** – led se uklidí sám (na obrazovce přestávky můžeš i tak stisknout **Y** a řídit ji),
- **ŘÍDÍM SÁM** – rolba vyjede a řídíš ji ty: páčka/D-pad = směr jízdy, **B** (nebo START) = hotovo.
  Kondicionér vzadu smaže stopy bruslí pod sebou, ukazatel ukazuje, kolik procent ušlapaného ledu
  je uklizeno. Co neuklidíš, zůstane na ledě i v další třetině,
- **VYPNUTÁ** – led se celý zápas neuklízí.

## Nastavení

Nastavení je rozdělené do karet (přepínání **LB / RB**, na klávesnici Q / E): **Obraz** (kamera, zoom, grafika, celá obrazovka, jmenovka,
záznam po gólu, FPS), **Zvuk** (hlasitost, komentář), **Hra** (obtížnost, střídání, fauly, zranění,
rolba), **Ovládání** (podmenu *Hráč 1 / Hráč 2 – ovladač* a *– klávesnice*: přemapování všech akcí i směrů,
zachytává se jen tlačítko z vybraného ovladače; *Test ovladačů* ukáže, co hra z ovladače čte;
nestandardní ovladače dostanou výchozí linuxové rozložení),
**Týmy** (vlastní názvy) a **Aktualizace** (verze, kontrola, instalace, automatika).

V menu *Exhibice*: domácí a hosté (karty s hodnocením týmu, **Y = soupiska** se statistikami všech
hráčů), délka třetiny, obtížnost (lehká / normální / těžká / legenda), střídání (automaticky / ručně).

V Nastavení dále: kamera (seshora / z boku),
zoom (5 úrovní, ve hře i tlačítkem LB), kvalita grafiky a pod ní vypínače jednotlivých efektů (stíny, zrcadlení ledu, stínování v koutech, záře, stopy – při sekání vypni nejdřív stínování v koutech a zrcadlení) (vysoká = zrcadlení ledu a ostré stíny,
střední, nízká — pokud by hra na zařízení trhala), hlasitost, hlasový komentář
(systémová syntéza řeči — pokud v systému není, hra je prostě bez komentáře), záznam po gólu.

## Kariéra

**Klub (mezi zápasy)** má čtyři podmenu:
- *Hráči a vytížení* – u každého hráče forma, morálka, únava a rozehranost. Kdo hraje hodně, je rozehraný, ale unaví se; kdo sedí,
  rozehranost ztrácí. Hráč, který hraje níž, než si podle kvality zaslouží, je nespokojený. Hráče přesuneš o formaci výš / níž
  (z poslední na farmu) a nastavíš mu plán: volno (vynechá příští zápas), normálně, trénink navíc (může se zlepšit, víc se unaví).
- *Týmové akce* – jedna za kolo: regenerace, extra trénink, porada s kapitánem (podle jeho vedení), den pro fanoušky.
- *Zázemí klubu* – stadion, tréninkové centrum, zdravotní středisko, marketing (tři úrovně).
- *Finance a sponzoři* – cena vstupného, nálada fanoušků a návštěvnost, sponzorské nabídky.
Po zápasech přicházejí události s volbou. Forma hráče mění jeho výkon v zápase i v simulaci.

**Vedení a historie:**
- Kariéru začínáš v jednom z osmi nejslabších klubů. Vedení zadá **cíl sezóny** (podle síly týmu od „skončit do 12. místa“ po finále).
  Výhry, prohry a hlavně splnění cíle mění **důvěru vedení** a tvou **pověst**. S vyšší pověstí přijdou po sezóně nabídky od lepších
  klubů (i z druhé konference); když důvěra spadne pod 20 %, vedení tě odvolá a vybereš si angažmá ve slabším klubu.
- Po sezóně se udělují **ocenění ligy** (nejužitečnější hráč, střelec, obránce, nováček). Obrazovka *Vedení a historie* ukazuje
  historii sezón, trofeje a klubové rekordy za tvého působení.
- **Skauting draftu:** atributy a potenciál mladíků vidíš jen jako odhad. Skaut (X, 100 tis. Kč) odhad zpřesní, po druhém poslání
  znáš hráče přesně. Zpráva skauta o minulosti hráče napoví, jak moc ještě poroste (ne vždy spolehlivě).
- **Sehranost formací:** formace, která hraje ve stejném složení, se sehrává (až +4 % k výkonu); výměna hráče sehranost srazí.
- **Styl hry** (Klub → Týmové akce): vyvážený, útok, obrana a brejky, kombinace, tvrdá hra. Platí v simulaci i pro spoluhráče v zápase.
- **Derby:** každý klub má rivala z divize. Na derby přijde víc lidí a výsledek víc pohne fanoušky, morálkou i důvěrou vedení.
  Série výher a proher se objevují ve zprávách.
- **Úkol vedení na zápas:** před derby vždy, jinak občas (vyhraj o dva góly, dostaň nejvýš jeden…). Za splnění je důvěra nebo peníze.
- **Uzávěrka přestupů:** mezi 17. a 22. kolem se občas ozve jiný klub. Silný chce tvého zkušeného hráče za svůj výběr v draftu
  a peníze, slabý nabízí oporu za tvůj výběr. S výběrem navíc vybíráš v draftu dvakrát, bez něj vůbec.
- **Zápas pod otevřeným nebem:** zhruba v každé druhé sezóně se první domácí zápas ligy hraje venku na velkém stadionu –
  nízké zimní slunce a dlouhé stíny, sněží, na ledě leží poprašek, přijde 2,5× víc diváků. Venkovní stadion jde zapnout
  i pro přátelské zápasy (Nastavení → Hra → Stadion).
- **Mistrovství světa:** po každé druhé sezóně turnaj sedmi zemí složených z hráčů ligy podle národnosti. Vybereš si zemi
  a zápasy odehraješ nebo nasimuluješ; za titul roste pověst a morálka tvých hráčů z té země.
- **Náklady:** na konci sezóny se z rozpočtu strhne provoz vylepšeného zázemí a část platů nad 24 mil. Kč.
- Délku série play-off (na 2, 3 nebo 4 vítězství) nastavíš v Nastavení → Hra.

V hlavním menu **KARIÉRA** převezmeš klub a vedeš ho sezónu po sezóně (pozice se ukládá
do prohlížeče, rozehranou kariéru jde kdykoli načíst).

- **Liga:** tvoje konference — 16 týmů, dvoukolově každý s každým (30 kol). Výhra 3 body, výhra po prodloužení
  či nájezdech 2, prohra po prodloužení 1. Tabulka, výsledky kola a statistiky střelců.
- **Play-off:** nejlepších 8 hraje na 2 vítězné zápasy (1–8, 4–5, 2–7, 3–6), pavouk až do finále.
- **Pohár:** vyřazovací pohár 8 týmů, kola se hrají mezi ligovými koly (po 10., 20. a 30. kole); losuje se z celé soutěže, i z druhé konference.
- **Zápasy** odehraješ sám (všechny připojené ovladače hrají za tvůj tým, soupeř je počítač)
  nebo je necháš **simulovat**; jde i „simulovat do konce sezóny“.
- **Soupiska a sestava:** přeskládání formací (A prohodí dva hráče, Y seřadí automaticky), X zvolí
  **kapitána** (na ledě mírně pomáhá při vhazování). Náhradníci a draftovaní hráči jsou na **farmě**. Mladí do 23 let se na farmě zlepšují nejrychleji (rychleji než ve třetí formaci) – pošleš je tam prohozením na soupisce. Nová kariéra začíná **draftem mladíků**, další draft je před každou sezónou.
- **Smlouvy a platy:** každý hráč má plat a smlouvu na 1–3 roky; výplaty týmu musí zůstat pod
  **platovým stropem 55 mil. Kč** (hlídá se i při přestupech). Hráči v posledním roce smlouvy
  prodloužíš (X o rok, Y o 3 roky), jinak v létě odejdou mezi volné hráče.
- **Draft:** po sezóně si vybereš jednoho z mladíků (18–19 let) s potenciálem A–D; slabší tým
  vybírá dřív.
- **Vývoj během sezóny:** třikrát za sezónu se mladí hráči zlepšují (víc ti, kdo hrají v 1.–2. formaci,
  a jen do svého potenciálu), veteráni nad 32 let pomalu ztrácejí.
- **Přestupy:** přestupní okno je otevřené do 23. kola, kupovat jde od všech 31 klubů. Hráče koupíš výměnou za svého hráče
  na stejném postu plus doplatek z rozpočtu; počítačové týmy přestupují mezi sebou, nabízejí
  se i volní hráči. Rozpočet roste z diváků na domácích zápasech a z prémií za umístění.
- **Zranění:** zraněný hráč vynechá podle typu zranění 1–14 zápasů (natažený sval, otřes mozku,
  zranění kolena, zlomené zápěstí…). Zranění vznikají v odehraných i simulovaných zápasech, jsou
  vidět na soupisce, v přehledu klubu a ve zprávách. Místo zraněného se formace posunou a díru
  zaplní junior z farmy.
- **Mezi sezónami** hráči stárnou: mladí se zlepšují, starší ztrácejí, nad 35 let končí
  a nahradí je junioři. Zprávy shrnují přestupy, ocenění a historii vítězů.

## Komentátor

Komentář je předem namluvený neuronovým českým hlasem **Piper „jirka“** (licence CC0) — 249 hlášek
včetně jmen hráčů a měst, uložených v `sounds/voice/`. Hra je skládá dohromady („Vyloučení! — Novák —
hákování“), takže funguje i bez systémové hlasové syntézy (ta na SteamOS chybí). Hlášky se dají
přegenerovat skriptem `tools/gen_voice.py` (potřebuje `pip install piper-tts`, ffmpeg a model hlasu).
U vlastních názvů týmů z editoru komentátor město vynechá.

**Kdy se střídá:** automatické střídání čeká, až tým vyveze puk z vlastního pásma; tam střídá jen úplně vyčerpaná formace.

**V brance při nájezdu:** drž páčku na stranu, kam střelec vystřelí. Uhodneš-li, brankář chytá výrazně líp, na opačné straně hůř.

**Po gólu:** spoluhráči se sjedou ke střelci a slaví s ním, kamera jede na ně. Zpomalený záznam je plynulý a ukazuje střelce, nahrávače i stav.

**Bodyčeky:** výpad se mírně stočí tam, kam soupeř ujíždí (do zad ne). Po tvrdém zásahu zůstane puk u místa nárazu, takže čisté
sražení se vyplatí, a čím tvrdší náraz, tím déle hráč leží.

**Puk ve vzduchu:** zvednutá přihrávka letí nejvýš 1 s a pak dokluzuje, výhoz v oslabení je ostrý a nízký. Letící puk se zastaví o tělo hráče
(spoluhráč se střele většinou uhne) a ve vzduchu se kolébá.

**Výkon:** postavy mimo záběr se nekreslí a stíny s odrazem v ledu se na vysoké kvalitě počítají jen jednou za snímek
(asi třikrát méně trojúhelníků při stejném obraze).

**Komentář a publikum:** komentátor průběžně jmenuje hráče, kteří získají puk, a stejnou hlášku neopakuje hned po sobě.
Hala fandí domácím: gól hostů přijme jen zahučením bez sirény (hraješ-li za hosty ty, siréna zůstane).

**Záběry na stadion a příběh zápasu:** před nástupem hráčů a o přestávkách kamera projíždí stadion
(A přeskočí rovnou na buly). V kariéře komentátor v úvodu řekne, jak jsou oba týmy na tom v tabulce,
a o přestávkách přidá formu, derby, play-off nebo tlak vedení klubu; totéž se ukáže v titulku dole.

Výchozí je **anglický komentátor** (hlas Piper „joe“, CC0, `sounds/voice-en/`) — má živější intonaci než
český hlas. Češtinu zapneš v Nastavení → Zvuk → *Jazyk komentáře*. Anglické hlášky se generují
`python3 tools/gen_voice.py en_US-joe-medium.onnx en`.

## Postavy a pohyby

Bruslení využívá původní nasnímané pohyby z reálného videa (rozjezd, ustálená jízda a zatáčka) včetně nohou, trupu a pánve; při couvání, smyku a dalších akcích je doplňuje procedurální animace. Simulace dál ukládá pohybové údaje do replaye a používá je pro efekty smyku. Výška postavy odpovídá soupisce a u mantinelu sleduje čepel skutečnou polohu puku. Při srážce hráčů se přenáší hybnost podle hmotnosti a kontaktní tření, korekce překryvu hráče nepustí za mantinel.

Hráči jsou postava **Universal Base Character** od Quaternius (CC0) s dresem a výstrojí
(objemné kalhoty, chrániče holení a kolen, ramenní a loketní chrániče, helma, brusle). Střely a oslavy
používají **skutečné pohyby z motion capture** (CMU Graphics Lab Motion Capture Database,
mocap.cs.cmu.edu, převedené na tuto postavu sadou codepawl/cmu-mocap-glb): příklep a švih podle
golfového švihu, oslava gólu podle „high five“. Bruslení, buly a vedení puku jsou dopočítávané
(volný záznam bruslení neexistuje). Soubor `models/player.glb` = postava + klipy. Pády a vstávání jsou také nasnímané (klipy 90_16, 90_17, 140_02 a 140_08): po hitu zezadu hráč padá dopředu na břicho, zepředu dozadu na záda, chvíli dojíždí po ledě a vstává přes kolena.

## Vývoj a testy

Herní logika je v `js/game.js` (jádro) a `js/game-*.js` (sestavy, pravidla, akce, fyzika, AI, průběh zápasu).
Testy se pouštějí bez instalace čehokoli: `node tests/run.js` (logika, asi 20 s) a volitelně
`node tests/browser.js` (potřebuje Playwright). Pokyny pro úpravy jsou v `CLAUDE.md`.

## Zdroje

- Grafika ve složce `gfx/` (pozadí menu, struktura ledu, loga týmů, reklamy smyšlených značek na mantinelech
  a v ledu, diváci, obličeje hráčů, kostka, odznaky výzev, portréty hráčů, diváci a panorama venkovního stadionu, dno bazénu, led pro curling) je vygenerovaná
  nástrojem Google Gemini.
- Zvuky ledu a haly (`sounds/fx/`), vše CC0 z [Freesound](https://freesound.org): „Skates on Ice“ (Rehanjo),
  „Freezer Ice Scrape Knife 10“ (Glitchedtones), „hockey outdoor player checked into boards“ (kyles),
  „ANI Big Pipe Hit“ (ani_music), „Referee whistle sound“ (Rosa-Orenes256), „Industrial Air Horn“ (mcpable),
  „Wood impact 1“, „Baseball calvary sting“ (vckhaze), „buzzer“ (guitarguy1985), „Group Ooh 1“ (CHallSmith),
  „boo“ (dr_skitz), „DullThud“ (TriqyStudio).
- Zvuky publika (`sounds/crowd/`), vše CC0 z Freesoundu: „Fans at Basketball Game“ (phillyfan972), „Hockey Cheering
  section – Kometa Brno“ (giddster), „crowd large cheer arena stadium hockey game“ a „crowd ext cheering whistling
  crazy“ (kyles).
- Pohyby z motion capture: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), převedené sadou
  codepawl/cmu-mocap-glb (`models/moves.json`, `models/clips.json`).
- 3D engine: [Three.js](https://threejs.org) (MIT, `lib/THREE-LICENSE`).
- Brusle: bota vygenerovaná z obrázku modelem **TRELLIS** (Microsoft, licence MIT), držák a nůž dodělané v Blenderu
  (`tools/gear.py`, zdroj `tools/src/skate-trellis.glb` → `models/gear.glb`).
- Helma, rukavice a brankářská maska s mřížkou: vygenerované službou **Meshy** (text → 3D, placený účet autora hry),
  upravené v Blenderu (`tools/kit.py` → `models/kit.glb`); plexi helmy je postavené skriptem. Díly mají barvu týmu.
- Lapačka, hrudní chránič brankáře a hokejky: obrázky z Gemini převedené na 3D službou **Meshy** (`tools/props.py` → `models/props.glb`).
- Model postavy: **Universal Base Character** od Quaternius (CC0, `models/player.glb`). Výstroj, barvy dresů
  a animace bruslení jsou dělané kódem ve hře.
- Zvuky efektů jsou srovnané na stejnou hlasitost (ffmpeg, EBU R128) a smyčky publika prolnuté, aby na švu neutichaly.
- Písmo menu: **Barlow Condensed** (The Barlow Project Authors, licence SIL OFL 1.1 – `fonts/OFL.txt`).
