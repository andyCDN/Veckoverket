# Sparade LinkedIn-jobb → Inkorg

**Jobb → Inkorg** visar nya sparningar. **Granska jobb** öppnar Veckoverkets
vanliga förhandsgranskning. Först **Spara jobb** skapar en ansökan. Inkorgen
är privat per konto. Upprepad hämtning, avsparning på LinkedIn och tillfälliga
fel ändrar inte befintliga kort. Döljning sparas över enheter; en redan
sparad ansökan med samma annons visas inte igen i Inkorgen.

## Aktivera (en LinkedIn-medlem per Supabase-installation)

1. Skapa en app för eget bruk enligt [LinkedIns guide för Member Data
   Portability (Member)](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/member-data-portability-member/).
   Begär medlemsprodukten enligt guiden (inte produkt för tredje part).
   Välj appen i LinkedIns **OAuth Token Tools → Create token**, markera
   `r_dma_portability_self_serve` och godkänn åtkomsten för ditt eget
   LinkedIn-konto. Synken läser bara domänen
   [SAVED_JOBS](https://learn.microsoft.com/en-us/linkedin/dma/member-data-portability/shared/snapshot-domain).
2. Kör migrationen `supabase/migrations/202612090001_linkedin_saved_inbox.sql`
   i målprojektet och publicera Edge-funktionen:
   `supabase functions deploy linkedin-saved-sync --project-ref <projekt> --use-api`.
3. Spara tre värden som **Edge Function Secrets** (aldrig i GitHub, frontend
   eller chatt): `LINKEDIN_SAVED_ACCESS_TOKEN`, `LINKEDIN_SAVED_OWNER_ID`
   (UUID för samma persons icke-anonyma konto i Supabase Authentication)
   och `LINKEDIN_SAVED_CRON_KEY` (en slumpmässig hemlighet).
4. Skapa Vault-hemligheterna `veckoverket_linkedin_saved_project_url`
   (https://<projekt>.supabase.co) och `veckoverket_linkedin_saved_cron_key`
   (samma slumpvärde som i Edge-funktionen). Kör därefter
   `supabase/linkedin-saved-scheduler.sql` i SQL Editor. Synken körs varje
   timme på minut 17 även när appen är stängd. SQL-filen är avsiktligt
   separat från migrationen: utan uttrycklig konfiguration startar ingenting.
5. Kontrollera första körningen under Cron i Supabase och sedan **Jobb →
   Inkorg → Senast synkad**. Klicka **Uppdatera inkorgen** för att läsa om
   listan. Knappen triggar inte en ny hämtning från LinkedIn.

## Förnya åtkomsttoken

Veckoverket förnyar inte token automatiskt. LinkedIn anger normalt 60 dagars
livslängd för en [OAuth-åtkomsttoken](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow#step-3-exchange-authorization-code-for-an-access-token).
Utgå från den giltighetstid LinkedIn visar för din token. Skapa en ny token
med samma app och behörighet enligt steg 1 innan den gamla löper ut. Ersätt
bara `LINKEDIN_SAVED_ACCESS_TOKEN` i **Edge Function Secrets**. Kontrollera
sedan nästa körning i **Jobb → Inkorg → Senast synkad**.

## Stäng av synken

Kör
`select cron.unschedule('veckoverket-linkedin-saved');`, ta bort
hemligheterna och återkalla behörigheten hos LinkedIn. Om du även vill radera
den importerade LinkedIn-datan, radera kontots poster i
`linkedin_saved_inbox` och `linkedin_saved_sync_state` efter avstängning.
Ansökningar i Veckoverket ligger separat och påverkas inte.
