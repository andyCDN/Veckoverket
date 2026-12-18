# Veckoverket

En svensk webbapp för veckoplanering, målhantering och uppföljning.

**Importera schema** i veckovyn öppnar ett flöde för inklistrad text eller en TXT-/CSV-fil. Det finns även under **Inställningar → Importera veckoschema** och direkt på `/importera-schema/`. Granska och redigera tiderna, välj startvecka och antal veckor och tryck **Ersätt planeringen och importera**. Inget ersätts före det steget. Avklarade/missade pass sparas, och externa kalenderbokningar kan behållas. Tidigare planerade pass arkiveras utanför kalendern. Schemat kan användas som standard för nya veckor; redan sparade veckor utanför intervallet behåller sina regler. Importen läser tillbaka den sparade planen innan den visar ett lyckat resultat. CSV-rubriken är `Dag;Start;Slut;Aktivitet;Område`, exempelvis `Mån;09:00;10:30;Söka jobb;career`.

Importens direktadress laddar planens lagring utan att starta kalendern eller ändra schemat automatiskt. Ett fel i den automatiska uppdateringen på huvudsidan lämnar originalplanen kvar och visar **Visa felorsak** samt en länk till importen. Vid andra startfel finns **Hämta appen på nytt**, som förnyar appens publika cache och behåller inloggning, lokal plan och väntande molnändringar.

Desktop och mobil delar samma risotryckspalett: naturpapper, marinblå text, kobolt, lime och korall. Logotyp, navigationsknappar och kort använder samma typografi och raka bläcklinjer med hårda tryckskuggor. Desktop behåller sin breda kalender och mobilen sin kompakta översikt.

Ovanför veckovyn finns **Måndagscheck**, **Fredagscheck** och **Dra och boka**. Checkarna öppnar varsin popup med veckans planering respektive uppföljning, även utan bokat checkpass. I desktopens veckokalender kan du också dra direkt i en tom yta i dagkolumnen för att skapa ett pass med vald start och sluttid. Drag uppåt fungerar också; Escape avbryter och befintliga bokningar går att redigera och flytta som tidigare. **Dra och boka** låter dig välja dag och markera en tidsperiod med mus, pekdrag eller tangentbord innan passet sparas. Samma ingångar finns även i dagvyn.

**Vanor** ligger i en högerspalt bredvid kalendern på desktop och ovanför kalendern på mobil och har egna veckomål: bestämda veckodagar eller valfritt antal dagar per vecka. Skapa en vana, välj startdatum och bocka av direkt i veckomatrisen. Framtida dagar kan inte markeras. Vanor kan redigeras eller pausas utan att avbockningar raderas; pausade vanor kan visas och återupptas. Första delveckans mål begränsas av startdatumet. Vanor ingår i arbetsytans sparning, säkerhetskopior, ångra och molnsynk. Vanor med tidsbehov kan planeras som kalenderpass. Genomförda vanepass räknas tillsammans med manuella avbockningar; samma dag räknas en gång. Manuella avbockningar registrerar inte kalenderminuter.

Mobilens veckoöversikt visar verkliga möten, fokusblock, uppgifter, deadlines och veckomål i en kompakt risotrycksvy. Huvudnavigationen är **Vecka**, **Jobb**, **Nätverk** och **Mer**. Mål, reflektion och inställningar finns under **Mer**. Dagplaneringen nås via **Visa dagplanering** i veckoöversikten. Nya uppgifter kan kopplas till datum och mål. Familjekategorin döljs i den professionella översikten utan att sparade bokningar ändras.

Appen kan installeras på hemskärmen med en egen RISO-ikon. På mobilen finns **Installera appen** under **Visa dagplanering → Verktyg**, och på datorn finns alternativet i **Inställningar**. Följ [installationsguiden på engelska](docs/install-app.md). Den sparade appvyn kan öppnas utan nät; inloggning, molnsynk och Google-import kräver anslutning.

Kalenderkopplingen med privat iCal-länk kan installeras helt i webbläsaren. Följ [Codespaces-guiden på engelska](docs/ical-calendar-setup.md); Node.js och installationskommandona körs i GitHubs molnmiljö.

## Starta lokalt

Kräver Node.js 22.13 eller senare och npm. Node 24 har använts vid verifiering.

```sh
npm ci
npm run dev
```

Öppna `http://localhost:3000` i din egen lokala miljö. Inga API-nycklar, databaser eller konton behövs. För produktion: `npm run build` följt av `npm start`.

## Publicera med GitHub Pages

Projektet innehåller `.github/workflows/pages.yml`. Flödet testar, bygger och publicerar den statiska appen vid push till `main`. Det kan också startas manuellt via **Actions → Deploy Veckoverket to GitHub Pages → Run workflow**.

Första gången:

1. Öppna **Settings → Pages** i GitHub-arkivet.
2. Under **Build and deployment → Source**, välj **GitHub Actions**.
3. Öppna **Actions → Deploy Veckoverket to GitHub Pages → Run workflow**, välj `main` och starta flödet om det första försöket hann köras innan Pages aktiverades.
4. När jobbet **deploy** är grönt öppnar du länken i körningens **github-pages**-miljö. Standardadressen är `https://andycdn.github.io/Veckoverket/`.

Om publicering är begränsad av arkivets synlighet eller organisationens inställningar behöver Pages tillåtas av en administratör. GitHub Actions-tokenet används automatiskt; inga egna åtkomsttoken behövs i flödet.

### Testa samma statiska version lokalt

```sh
npm run build:pages
npm run preview:pages
```

Förhandsvisningen serverar `out/` på `http://localhost:4173/Veckoverket/`. Kör `npm run test:pages` efter bygget för att testa hela webbläsarsviten mot de exporterade filerna; testverktyget startar förhandsvisningen automatiskt.

`build:pages` aktiverar `output: "export"` och `trailingSlash` utan att ändra den vanliga utvecklingsservern. Standardprefixet är `/Veckoverket`. GitHubs `configure-pages` levererar rätt prefix i Actions, även för en egen domän där prefixet är tomt. För en lokal export under ett annat prefix sätter du samma `PAGES_BASE_PATH` vid både bygge och förhandsvisning. `npm start` används för det vanliga serverbygget, inte för `out/`.

Utan ett konfigurerat molnprojekt sparas planen på den här enheten. Med Supabase anslutet krävs inloggning och planen läses och sparas automatiskt i kontot. GitHub Actions läser projektets publika anslutningsuppgifter från repository variables. Följ [den stegvisa installationsguiden på engelska](docs/cloud-setup.md) för att skapa projektet, installera databasen och aktivera molnlagring på den befintliga Pages-adressen.

## Det som fungerar

- Loggan återgår till startsidans aktuella veckoöversikt på mobil och dator, även från dagläge eller en gammal veckolänk. Inloggning och sparad plan behålls.
- Startskärmen tonar bort mjukt över den färdiga sidan på 1,5 sekunder och tas sedan bort helt. Minskad rörelse stänger av övergången; hämtningsfel behåller sina återställningsknappar tills planen kan visas.
- Svensk kalender med måndag som veckostart. Telefonen visar dagens aktiviteter i en dagsagenda med stora tryckytor och dagbyte; surfplattan och datorn visar veckoschema. Separata vyer för översikt, planerare, mål, inställningar och reflektion.
- Varje kalenderhändelse har en kryssruta för Genomförd. Markeringen kan återställas och sparas med planen; genomförd tid visas i veckoreflektionen.
- Måndagar innehåller 15 min veckostart och fredagar 30 min veckoavstämning med sparade övningar, uppföljning av veckomål och nästa veckas plan. Klicka på passet för att öppna övningen. [Beskrivning på engelska](docs/weekly-routines.md).
- Skapa, redigera och ta bort aktiviteter. Dra till en annan dag med samma starttid; ändra datum och klockslag i formuläret. Alla redigeringar kan göras utan mus.
- Låst tid kan bara ändras uttryckligen i formuläret eller genom inställningarna; den kan inte dras. Skyddad tid flyttas som ett helt block om dess regel tillåter det.
- Regelbaserad planering med redigerbara dagar, tider, lunch, familjetid, tidsbudgetar, prioriteringar, passlängd, buffert och helger. Egna livsområden stöds.
- Valbar automatisk veckoplanering: jobb och kompetensutveckling får morgontid i lediga luckor, och ändrade bokningar räknar om framtida förslag. Aktivera under **Planera veckan → Aktivera och använd planen**. Läget kan pausas utan att den sparade planen ändras. [Guide på engelska](docs/automatic-planning.md).
- En eller två hela musikförmiddagar, två eller tre träningspass. Omedelbar förhandsvisning av utrymmet i inställningarna, med förklaringar vid kapacitetsbrist.
- Långsiktiga mål, veckomål, uppgifter, aktiviteters målkoppling, genomförd tid och veckoreflektion. Tid och resultat visas separat.
- Återkommande aktiviteter varje vecka eller varje vardag. Befintliga och tidigare veckor bevaras. Nya veckor genereras vid navigering. Regeln läggs även in när en befintlig vecka genereras om.
- Automatisk lokal lagring, JSON-export och validerad import. Korrupt lagring skrivs inte över. Vid lagringsfel visas ett meddelande; exportera då en säkerhetskopia.
- Nollställ planering och statistik från inställningarna, med bekräftelse och valfri säkerhetskopia. Profil, kategorier och sparade planeringsregler behålls. [Beskrivning på engelska](docs/reset-planning.md).
- Google Kalender för Gmail- och Google-konton: välj kalendrar, förhandsgranska, kategorisera och importera bokningar. Kategori kan också väljas på sparade bokningar och följer med vid uppdatering. Upptagen tid ingår i planeringen och vald kategoris tidsuppföljning; importerade händelser kan bockas av. [Installationsguide på engelska](docs/google-calendar-setup.md).
- Privat iCal-länk som enklare Google-anslutning: klistra in länken en gång, förhandsgranska och importera. Den visade veckan uppdateras automatiskt medan appen är öppen. Kategorier och genomförd status bevaras. Länken lagras krypterad via en Supabase Edge Function och ingår inte i säkerhetskopior. [Installation via GitHub Codespaces, helt i webbläsaren](docs/ical-calendar-setup.md) (guide på engelska).
- Automatiska kategoriregler för kalenderbokningar: matcha rubrik, välj kategori och prioritera regler. Manuella val bevaras och kan återställas till Automatisk. Regler används vid både Google- och iCal-import och kan tillämpas på sparade bokningar.
- Ångra sparade ändringar, inklusive borttagning och omplanering, via Verktyg, meddelandet eller Ctrl/Cmd+Z utanför textfält. Historiken gäller den öppna sessionen och hålls åtskild mellan konton.
- Uppföljning över fyra eller tolv veckor under Veckoreflektion: filtrera livsområde och jämför tidsmål, planerad tid och genomförd tid. Saknade veckor skapas inte. [Guide för regler, ångra och statistik](docs/planning-tools.md).
- Supabase-inloggning med automatisk hämtning och sparning av hela kontots arbetsyta, en separat enhetscache, återhämtning efter avbrott och revisionskontroll vid samtidiga ändringar. Befintlig lokal plan flyttas efter ett uttryckligt val vid första inloggningen.

## Jobb, nätverk och deadlines

**Jobbspaning** hämtar automatiskt relevanta annonser från Ideella jobb, Stockholms stads jobbdatabas och Jobba statligt varje dag, tillsammans med det tidigare publicerade urvalet. Fullständig annonstext och ansökningslänk följer med till granskningen. **Källor och sökurval** visar urval och senaste lyckade kontroll per källa. [Hämtning, källor och felsökning](docs/job-watch.md).

**Sålla**, **Välj** och **Sök** är jobbvyns huvudsteg. Sålla visar en annons i taget i automatiskt matchad ordning; **Intressant** och **Ointressant** går direkt vidare. Piltangenter fungerar när fokus inte ligger i en kontroll. Obedömda jobb ligger kvar. Välj visar **Mitt urval**, med sparad manuell ordning. **Påbörja ansökan** skapar först då ett utkast. Sök visar pågående arbete, väntan och historik. Veckans prioriteringar finns direkt i listan. Uppföljning föreslås sju dagar efter sista ansökningsdag, tidigast idag, eller om en vecka om deadline saknas.

Tydligt fel yrkesinriktning eller placering sorteras automatiskt till **Bortsorterade**, där orsaken kan granskas och jobbet markeras som intressant manuellt. Jobb med obligatoriska krav som användaren uttryckligen markerat utan CV-stöd sorteras också bort. Osäkra jobb ligger kvar under **Sålla**. Ett manuellt valt återkomstdatum går före filtret, och sorteringen ändrar inga sparade ansökningar eller kalenderpass.

**Jobb → Rapportunderlag** samlar månadens sökta jobb, genomförda intervjuer och andra registrerade aktiviteter inför aktivitetsrapporteringen till Arbetsförmedlingen. Föregående månad är förvald. Ansökningsdatum och arbetsort kan kompletteras direkt; osäkra datum räknas inte fram från registrering eller deadline. Välj vilka övriga aktiviteter som ska ingå, kopiera underlaget eller ladda ner CSV och öppna Arbetsförmedlingen via länken i vyn. Rapportvalen sparas privat i kontot. Själva rapporten lämnas hos Arbetsförmedlingen.

**Mina jobb → Lägg till jobb → Spontanansökan** öppnar registrering utan annons. Direktknappen **Registrera spontanansökan** finns också i **Mina jobb** och **Rapportunderlag**. Ange arbetsgivare, yrkesroll och datum då ansökan skickades; arbetsort är valfri. Ansökan sparas som skickad utan annonslänk och ligger under **Väntar på svar**. Den tas med som ett sökt jobb i skickatmånadens rapport och märks **Spontanansökan** i visning, text och CSV. Registrerar du direkt från rapporten väljs rätt månad automatiskt. Samma arbetsgivare, yrkesroll och datum kan inte dubbelregistreras. Kalendern ändras inte och du väljer själv om du vill lägga till en uppföljning.

Jobbvyn har tre fasta huvudval: **Mina jobb**, **Jobbspaning** och **Rapportunderlag**. De finns kvar även inne i en ansökan och följer med vid rullning. Tillbaka-knappen leder till listan, jobbspaningen, rapporten eller veckans arbete beroende på varifrån ansökan öppnades. **Fler verktyg** finns i samma navigering i alla jobbvyer och samlar CV-underlag, flerimport, inklistrade besked och deadlines. En ansökan kan också öppnas direkt från rapportunderlaget och återgå till samma rapportmånad.

I **Mina jobb** väljer användaren högst tre **Veckans val** per vecka, med nästa steg och ansökningsdag direkt i översikten. Tomma veckoval är hopfällda från start och öppnas när ett jobb väljs. Kalendern ändras inte av valen eller veckobläddringen här. Jobbvyn återupptar den öppna ansökan på rätt arbetssteg och bevarar sökning, filter, vald vecka, rapportmånad och position på enheten. Navigeringsminnet hålls isär per konto; ansökningens arbetssteg och veckans val använder kontots befintliga synkning.

**CV för jobbmatchning → Läs in filer (PDF, PowerPoint eller text)** läser flera `.pdf`, `.ppt` och `.pptx` samtidigt, tillsammans med eventuella textfiler. Texten läggs till med filnamn och sid- eller bildnummer för granskning före sparning. Originalfilerna behandlas i webbläsaren. Dolda PowerPoint-bilder och talaranteckningar hoppas över. Skannade PDF:er utan läsbar text, lösenordsskyddade och trasiga filer får tydliga fel. Befintliga texter och andra lyckade importer bevaras. Upp till tio filer och 60 000 tecken stöds; fler detaljer finns i [jobbspaningens dokumentation](docs/job-watch.md).

**Jobbsök** och **Nätverkande** är separata livsområden. Deras gemensamma tidsbudget delas 75/25; ett ändrat tidsmål i inställningarna justerar båda. Planeraren fördelar även extra ledig tid mellan dem och tar hänsyn till minsta passlängd. Kontaktbokningar får Nätverkande som förvald kategori, ansökningsuppföljningar får Jobbsök. Äldre arbetsytor får kategoridelningen vid inläsning utan att sparade pass, genomförda aktiviteter eller historiska veckomål ändras. Äldre gemensamma pass ligger kvar i sin ursprungliga kategori och kan kategoriseras manuellt.

Jobbets nästa steg kan filtreras på **Idag**, **Kommande sju dagar**, **Försenade** och **Utan datum** inne i dess detaljvy. Avslag och avslutade ansökningar ingår inte i åtgärdsfiltren. **Markera nästa steg klart** registrerar utfallet i historiken och tömmer åtgärden och dess uppföljningsdatum; kalenderpassens status ändras inte.

**Vecka** börjar med dagens genomförda pass, pågående eller nästa bokade pass och obokade nästa steg med datum till och med idag. En uppföljning öppnar rätt post i **Jobb → berörd ansökan** eller **Nätverk → Uppföljningar**. Kalenderns kategorier finns under **Filtrera pass** och den fullständiga passlistan under **Alla veckans pass**.

Uppgifter och väntelägen har ett gemensamt kortflöde. **Egen uppgift** har ett klart-senast-datum och **Boka arbetstid**; **Väntar på annan** har ansvarig mottagare, bevakningsdatum och **Boka uppföljning** från det datumet. Väntan skapar ingen automatisk kalenderbokning. Bokning från ansökan, kontakt eller nästa-steg-lista använder samma åtgärds-id och förhindrar dubbelbokning. Äldre aktiva pass med samma koppling och rubrik känns igen utan att skrivas om. Ett bokat steg öppnar det befintliga passet; efter genomfört pass krävs fortfarande en uttrycklig markering av nästa steg som klart. Kalenderutfall och historik bevaras.

**Dokumentunderlag** sparar annonslänk och annonstext samt flera dokumentversioner med typ, länk, versionsnamn och skickat datum. Länkar öppnas i ett nytt fönster; materialet sparas i samma arbetsyta och molnsynk som ansökan.

**Boka intervju** lägger in ett låst intervjupass och, om önskat, ett skyddat förberedelsepass före mötet. Allt sparas atomiskt: vid kapacitetsbrist ändras varken kalender eller ansökan. Ansökans status blir Intervju, och aktuella kalenderpass kan öppnas direkt från ansökan. **Intervjuanteckningar** sparar förberedelser, utfall, nästa steg och uppföljningsdatum. Genomfördmarkering ändrar endast intervjupassets status, inte förberedelser eller andra aktiviteter. Datum och status läses från de verkliga kalenderpassen även efter manuell redigering.

**Öppna intervjuunderlag** samlar annons, dokumentversioner med inskicksdatum, kontaktpersoner, kontaktlogg och tidigare ansökningsanteckningar. Förberedelsepunkter, egna punkter, utfall, arbetsgivarens återkoppling och nästa steg sparas tillsammans. Återkoppling registreras även i ansökningshistoriken.

På inspelningssidan visar **Från samtal till nästa steg** förslag från en färdig AI-sammanfattning. Användaren väljer uttryckligen poster, redigerar åtgärd/ansvarig/datum/orsak och sparar. Citat matchas mot de faktiska transkriptionerna och länkas till en eller flera privata ljuddelar; ingen exakt ordtid uppfinns. Otydliga datum lämnas tomma. Upprepad import skapar inte dubbletter, och befintliga nästa steg skrivs inte över. Kalenderbokning kan förhandsvisas direkt från åtgärden och sparas tillsammans med den, eller göras senare från den gemensamma listan. Välj Egen uppgift eller Väntar på annan; den senare bokas som bevakning. Den befintliga AI-tjänsten behöver kunna skapa en färdig sammanfattning.

Inspelningssidan har sökbar transkription med ljudhänvisningar, rättelser med bevarad originaltext och äldre sammanfattningsversioner. Tidigare överenskommelser kan följas upp mellan samtal som uppfyllda, ändrade eller fortfarande öppna, med historik och bevarade kalenderpass. Serverkön kan fortsätta efter sidstängning när allt ljud är verifierat. Dessa serverfunktioner installeras med `npm run deploy:recording`, som behöver `SUPABASE_ACCESS_TOKEN` som miljöhemlighet och installerar de additiva migrationerna, båda Edge-funktionerna och schemaläggningen. Se [inspelningsguiden](docs/recording-setup.md). En äldre serverinstallation behåller tidigare funktioner och erbjuder ingen rättelse eller bearbetning efter sidstängning förrän uppdateringen är installerad.

**Visa historik** visar registrering, statusändringar, ändrade nästa steg och egna daterade kontakt-, intervju- och återkopplingsanteckningar. Äldre ansökningar får ingen automatiskt konstruerad historik. Kontakter kopplas via ansökningsformuläret och kan öppnas från ansökan. Historik och kopplingar följer med i säkerhetskopior, ångra och kontoavgränsad molnsynk. Borttagna kontakter visas som borttagna utan att tidigare händelser raderas.

Under **Jobb** finns en samlad jobblista med **Att göra**, **Väntar på svar** och **Avslutade**, med antal per läge och sökning på tjänst, arbetsgivare och nästa steg. Listan visas som kompakta rader på dator och kort på mobil. Ett jobb öppnar en gemensam detaljvy med annons, dokumentversioner, egna uppgifter, bevakningar, intervjuer och historik. Huvudknappen följer läget: förbered ansökan, fortsätt med CV, förbered intervju eller följ upp. **Markera skickad** uppdaterar status och historik efter bekräftelse och erbjuder ett valfritt bevakningsdatum. Förberedelsestegets identitet avslutas så att gamla bokningar inte räknas som en ny uppföljning. Kalenderutfall och dokument bevaras. Framtida bevakningar visas under väntan tills deras datum nås.

**Lägg till jobb** börjar med länk eller annonstext och en granskning av tjänst, arbetsgivare och sista ansökningsdag. LinkedIn använder den befintliga annonsläsningen; andra länkar kan sparas med manuell komplettering eller inklistrad annonstext. Inget jobb sparas före **Spara jobb**. Flera LinkedIn-jobb importeras från **Fler verktyg**. **Klistra in besked** på en rad eller i detaljvyn förväljer rätt ansökan och kräver granskning innan status och nästa steg ändras.

**Nätverk** grupperar kontakter i **Att följa upp**, **Väntar på svar** och **Övriga kontakter**, med tomma grupper dolda. Korten visar nästa steg, datum och senaste kontakt. **Logga samtal/mejl** sparar datum, kanal, anteckning och valfritt nästa steg tillsammans. **Tidslinje** samlar kontaktlogg, kalenderpass och registrerade ändringar av överenskommelser med senaste datum överst. Kontakter kan sökas på namn eller organisation. Alla pass kan öppnas och redigeras i Vecka.

**Deadlines** tar delsteg i utförandeordning och placerar dem bakåt från sista datum och klockslag, högst ett år framåt. Förslaget respekterar sparade veckoregler, kalenderimport, lunch, familjetid och buffert. Befintliga planer ändras inte. Nya veckor förbereds med låsta reservationer, skyddade och återkommande pass samt veckorutiner. Om alla delsteg inte ryms sparas ingenting; frigör tid eller justera delstegen. Sparade kalenderpass uppdateras inte automatiskt när en deadline redigeras. Öppna dem i kalendern för att ändra eller ta bort dem innan en ny bakåtplanering.

**Omplanera resten av dagen** visar ett förslag för dagens framtida flexibla, flyttbara pass efter närmaste deadline och därefter prioritet. Deadlinepass kan flyttas inom sin sluttid och delstegens ordning. Vid lika deadline och prioritet ordnas jobbsök/nätverkande mot cirka 75/25 utifrån veckans redan bevarade tid; befintliga pass byter inte kategori eller längd för att tvinga fram kvoten. Påbörjade, genomförda, överhoppade, låsta, skyddade, återkommande och importerade pass ligger kvar. Övriga dagar och passens längd bevaras. Förhandsvisningen visar tider före/efter, deadlinevarningar och oplacerade pass. Förslaget används uttryckligen och kan ångras. Om alla pass inte kan placeras bevaras hela originalplanen.

Ansökningar, kontaktloggar, deadlines och kalenderkopplingar ingår i samma arbetsyta, säkerhetskopior, kontoavgränsade cache och revisionskontrollerade Supabase-synk som övriga planer. Äldre säkerhetskopior fungerar utan migrering. Borttagning av ansökan, kontakt eller deadline lämnar kalenderpassen kvar. Kalenderintegrationen läser Google/iCal; de nya passen sparas i Veckoverket och skrivs inte tillbaka till Google.

## Planeringsregler och antaganden

`src/lib/planner.ts` är en fristående, deterministisk modul. Den tar in regler och data och returnerar ett veckoförslag samt konflikter. Den använder inte AI eller externa API:er.

1. Hårda begränsningar: tillgänglighet, låsta åtaganden, inga överlappningar, buffert och sammanhängande skyddade pass. Egna och flyttade aktiviteter samt registrerade utfall bevaras vid generering. Ändrade inställningar ersätter systemets oredigerade tidsreservationer. Förslag med hårda konflikter kan inte appliceras.
2. Mjuka preferenser: musik tisdag/fredag, träning efter lunch, studier onsdag/torsdag. En annan giltig placering är tillåten när det behövs.
3. Optimeringsmål: skapa skyddade pass först, tillgodose kategorier i prioritetsordning (5 först), fyll sedan återstående giltiga luckor med jobbsökande. Detta är en enkel heuristik, inte en globalt optimal sökalgoritm. Den kan därför föreslå omprioritering även när en annan manuell placering skulle kunna passa.

Standardveckan ger 25 timmar utöver lunch och familjetid. Tidsmålen är 10 h kompetens, 7 h musik, 3 h träning och 3 h 45 min jobbsök och 1 h 15 min nätverkande. Veckostart och veckoavstämning behöver ytterligare 45 minuter. Motorn använder lediga luckor eller kortar oredigerade, delbara förslag och redovisar den tid som då saknas mot tidsmålen. Med standardreglerna blir bristen 15 min jobbsökande och 30 min kompetensutveckling. Mål ändras inte automatiskt. Ett tredje träningspass vid två musikförmiddagar ger också en synlig kapacitetsbrist; frigör tid eller justera reglerna i inställningarna.

Buffert gäller mellan aktiviteter, även intill lunch och familjetid, men inte mellan två låsta åtaganden. En hel musikförmiddag fram till lunch och en positiv buffert före lunch går därför inte ihop; detta rapporteras. Tidigare veckor påverkas inte när inställningarna ändras. Varje genererad vecka sparar en kopia av sina regler och tidsmål för historisk jämförelse. Skyddade musikpass behåller sin plats vid omgenerering om automatisk flytt inte är tillåten; ett uttryckligen minskat antal frigör överflödiga genererade förmiddagar. Genomförd tid baseras på hela aktivitetslängden för statusen Genomförd, inte på en inbyggd tidtagare. Överhoppade aktiviteter redovisas som planerade men inte genomförda.

Återkommande regler startar på det valda datumet. Ändring av en series tider uppdaterar framtida, planerade tillfällen atomiskt om inga hårda konflikter uppstår. Ändring av veckodagar används vid kommande generering; befintliga tillfällens datum flyttas inte automatiskt. Borttagning av regeln i inställningarna lämnar befintliga tillfällen kvar. Kalenderns ”Ta bort serien” tar också bort framtida planerade tillfällen. Om ett enskilt tillfälle tas bort kan regeln återskapa det vid en ny generering; undantag för enstaka datum är ännu inte implementerade.

Datum lagras som lokala `YYYY-MM-DD`, tider som minuter från midnatt i Europe/Stockholm. Ren datumaritmetik använder UTC mitt på dagen för att undvika fel vid sommar-/vintertid. Google-importen konverterar externa tidsstämplar vid integrationsgränsen, inklusive tidsomställningar och händelser över midnatt.

## Struktur

```text
src/app/                  Next.js App Router och global stil
src/components/           Presentation och användarflöden
src/lib/types.ts          Domänmodell och gränssnitt för framtida integrationer
src/lib/planner.ts        Planering, kapacitet och hård validering
src/lib/date.ts           Datum och svensk presentation
src/lib/defaults.ts       Exempelprofil och startvärden
src/lib/storage.ts        Lokal lagring, import/export och validering
src/lib/supabase.ts       Supabase Auth och versionskontrollerad molnadapter
src/lib/workspace-sync.ts Automatisk sparning, kontoavgränsad cache och konflikter
src/lib/google-calendar.ts Google Calendar API, import och uppdatering av källhändelser
src/lib/google-time.ts    Tidszoner och uppdelning av externa händelser
src/test/                 Automatiska tester av regler och lagring
e2e/                      Webbläsartester för dator och mobil
supabase/migrations/      PostgreSQL-schema och RLS
```

React, TypeScript, Next.js, dnd-kit och Lucide. CSS använder designvariabler och responsiva layouter utan ett ytterligare komponentramverk. PUNK × RISO v2.5 använder kittets displaystack, Arial för brödtext och Courier New för metadata, utan externa typsnittsanrop. Kalendern visar en aktiv dag och passkort i tidsordning. Missade jobb- och nätverkspass kan följas upp och bokas om med koppling till ursprungspasset. Se [designbeskrivningen](docs/riso-design.md).

## Test och kontroll

```sh
npm test
npm run typecheck
npm run build
npm run test:e2e
```

Webbläsartesterna använder Chromium på `/usr/bin/chromium`. Ange `CHROMIUM_PATH=/annan/sökväg` om det finns någon annanstans. För Playwrights nedladdade Chromium, byt `executablePath` i `playwright.config.ts` till `undefined` och kör `npx playwright install chromium`. Testkonfigurationen startar utvecklingsservern automatiskt om den inte redan körs.

Tester täcker musikalternativen, korrekta kategoritimmar, tredje träningspasset, helgkapacitet, överlappning, skyddade och låsta block, buffert/minimipass, återkommande aktiviteter, årsskifte, tidsomställning och lagring/återläsning. Webbläsartester täcker verkliga formulärflöden, persistens, mobilnavigation och kalender.

## Molnlagring med Supabase

Följ [Activate cloud storage for Veckoverket](docs/cloud-setup.md). Guiden använder de engelska etiketterna i Supabase och GitHub. Koden fungerar med GitHub Pages; den behöver ingen separat webbserver.

För nya projekt räcker `supabase/migrations/202610290002_workspace_sync.sql`. Det är ett fristående, återkörbart SQL-skript som också uppdaterar befintliga installationer. Det tidigare initialschemat förbereder normaliserade domäntabeller; den nuvarande molnadaptern använder i stället ett atomiskt JSON-dokument per konto i `workspaces`.

RLS begränsar alla dokument till det inloggade kontot. `save_workspace` kontrollerar både kontots identitet och förväntad revision, och servern ökar revisionen vid varje uppdatering. En föråldrad enhet kan därför inte tyst skriva över en nyare version. Appen visar konfliktval och export av enhetens kopia.

Automatisk sparning sker efter kort debounce. Uppdateringar hämtas vid inloggning, när sidan åter får fokus, när nätverket återkommer och var 30:e sekund i en synlig flik. Bakgrundshämtning pausas under redigeringsformulär. Väntande ändringar har en separat cache per konto; den gamla lokala lagringsnyckeln laddas aldrig automatiskt upp till ett annat konto. Utloggning tar bort kontots data från gränssnittet.

`npm test` verifierar även synkmotorn och kör SQL-skriptet i lokal PostgreSQL via PGlite, inklusive RLS, ägarkontroll och samtidiga revisionskonflikter. `npm run test:cloud` använder en simulerad Supabase-tjänst för webbläsarflödena. Google-flödena testas med simulerad Google-inloggning och Calendar API. Ett nytt produktionsprojekt måste fortfarande verifieras efter installationen; inga externa Supabase-uppgifter finns i repositoryt.

## Begränsningar och nästa steg

Appen fungerar lokalt och har en förberedd automatisk Supabase-anslutning. Google Kalender kan läsas via manuell Google-inloggning eller en sparad privat iCal-länk. iCal uppdaterar den visade veckan medan appen är öppen och kräver en installerad Supabase Edge Function. Synk när appen är stängd och skrivning till Google ingår inte. Appen har ingen AI-tolkning, automatisk historikbaserad optimering, notifieringar eller samarbete mellan flera användare. Integrationsgränssnitt finns i `types.ts`; externa förslag ska alltid gå genom samma regelvalidering.

De tre viktigaste nästa stegen är:

1. Skapa och anslut ett riktigt Supabase-projekt, verifiera e-post och produktionens RLS enligt installationsguiden och besluta om eventuell normaliserad lagring.
2. Utöka motorn med sökning efter alternativa giltiga placeringar, undantag för återkommande aktiviteter och godkända omprioriteringar.
3. Lägg vid behov till bakgrundsuppdatering via en serverbaserad kalenderanslutning, följt av en AI-assistent som enbart lämnar validerbara förslag.

## Veckomål, vanor och måndagscheck

Veckans mål visas tillsammans med sina uppgifter i veckovyn. **Föreslå pass** öppnar ett gemensamt planeringsflöde där uppgifter och vanotillfällen kan väljas och prioriteras. Ange 15–240 minuter per pass och välj vid behov dag. Granska förslaget innan **Lägg in … pass i veckan**. Obundna, framtida genererade pass i samma område kan ersättas av det konkreta arbetet; övriga bokningar skyddas. Arbete som inte ryms visas som **Behöver fortfarande planeras**. Större arbetsuppgifter kan delas i flera konkreta uppgifter.

Måndagscheckens **Planera veckans mål och vanor** öppnar samma flöde och återgår till checken efter planering. Redan bokade uppgifter öppnar sitt befintliga pass. Genomförd arbetstid markerar inte automatiskt en jobbmålsuppgift som klar; utfallet bekräftas med uppgiftens avbockning. Pass som hör till en vana räknas automatiskt i vanomatrisen när de genomförs. En kalenderbaserad avbockning öppnar sitt källpass om du vill ändra den. Paus och ändrade vanomål raderar inte bokningar eller historik.

### Jobbspaning – ytterligare källor

Platsbanken hämtas via Arbetsförmedlingens JobSearch-API. Sökningen använder yrkesord, Stockholms län, utan distansundantag för andra orter, med fulltext, ansökningslänk och sista ansökningsdag där uppgifterna finns. Offentliga Jobb läses direkt från den publika listan för Stockholms län med Chromium, följt av respektive originalannons. Platsbanken och Offentliga Jobb får ett skärpt urval efter arbetsuppgifter, samhällsinriktning, specialistkrav och verifierad lokal placering; inget artificiellt tak används. Offentliga Jobbs direkthämtning måste verifieras mot den levande sidan. Kontrollera alltid originalannonsen om datum eller annonstext saknas. Ingen av API-hämtningarna använder privata uppgifter.

### Ansökningsagent i ChatGPT

Aktivera projektvalet en gång per personlig webbläsare via den privata aktiveringslänken. Projekt-ID läses från adressfragmentet, tas bort ur adressfältet och sparas efter bekräftelse i lokal lagring för webbplatsens ursprung. Det ingår inte i arbetsytans synk eller export. Använd inte på delad dator. Kopplingen kan tas bort via Hantera CV-koppling.

Öppna ansökningsagenten förbereder ett uppdrag i projektet med annonslänken. Kontrollera att det är en offentlig annons. Bara vissa numeriska jobbparametrar behålls. Uppdraget och länken kan synas i webbläsarhistoriken. Kontrollera uppdraget innan du skickar det i ChatGPT. Vid saknad koppling eller olämplig länk används urklipp. Om annonsen inte går att läsa eller om du har redigerat den lokalt, använd Visa CV-underlag. Godkända Canva-länkar läggs till manuellt under Dokumentunderlag.
