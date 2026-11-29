const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
try {
  const health = await fetch(`${appUrl}/api/health`).then((r) => r.json());
  if (health.mode !== "demo")
    throw new Error("Local demo mode is not enabled; no data was changed.");
  // Root initializes the persistent local repository. Seeding is create-once and never clears data.
  const response = await fetch(appUrl);
  if (!response.ok) throw new Error("Portal could not initialize.");
  console.log("Local demo initialized without clearing existing data.");
  console.log(
    "Retailer: retailer@astech.demo | Distributor: distributor@astech.demo | Admin: admin@astech.demo",
  );
  console.log("Local demo password: Demo@12345");
} catch (error) {
  console.error(error.message);
  console.error("Start npm run dev first. Set NEXT_PUBLIC_APP_URL if using a different port.");
  process.exitCode = 1;
}
