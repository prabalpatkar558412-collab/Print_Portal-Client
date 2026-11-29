import { writeFileSync } from "node:fs";
import { serviceSeed, demoIds } from "../src/config/catalog.ts";
const literal = (value) =>
  value === null
    ? "null"
    : typeof value === "boolean" || typeof value === "number"
      ? String(value)
      : `'${String(value).replaceAll("'", "''")}'`;
const sql = [
  "-- Development catalog only. No real personal identifiers, passwords, or auth users.",
  "-- Idempotent seed: use supabase db reset only on a disposable LOCAL project.",
  "begin;",
  `insert into public.api_providers(id,name,code,enabled,mode,priority,timeout_ms,status,credential_reference) values('${demoIds.provider}','Synthetic document sandbox','mock',true,'demo',1,15000,'operational','none') on conflict(code) do nothing;`,
  "insert into public.service_categories(name,sort_order) values('Documents',1),('Utilities',2),('Recharge',3) on conflict(name) do nothing;",
  "insert into public.application_settings(id,portal_name,support_email,support_mobile,whatsapp_url,minimum_recharge,maintenance_mode,registration_enabled,announcement_banner,primary_color,document_retention_hours) values('portal','AS TECHNOLOGY','support@example.com','','',10000,false,true,'All document outputs are synthetic demos. Live providers are disabled.','#7367F0',24) on conflict(id) do nothing;",
  "insert into public.announcements(id,title,body,enabled,tone) values('40000000-0000-4000-8000-000000000001','Welcome to your workspace','Document services use synthetic data. Approved live integrations are not enabled.',true,'info') on conflict(id) do nothing;",
];
for (const [index, service] of serviceSeed.entries()) {
  const id = `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;
  const row = {
    ...service,
    id,
    provider_id: demoIds.provider,
    input_schema: JSON.stringify(service.input_schema),
  };
  sql.push(
    `insert into public.services(${Object.keys(row).join(",")}) values(${Object.values(row).map(literal).join(",")}) on conflict(code) do nothing;`,
  );
  sql.push(
    `insert into public.provider_service_mappings(provider_id,service_id,provider_service_code,enabled) values('${demoIds.provider}','${id}',${literal(service.code)},true) on conflict(provider_id,service_id) do nothing;`,
  );
}
sql.push("commit;\n");
writeFileSync(new URL("../supabase/seed.sql", import.meta.url), sql.join("\n"));
console.log("Wrote synthetic catalog seed.");
