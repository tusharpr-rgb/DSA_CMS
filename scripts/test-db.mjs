import pg from "pg";
const { Pool } = pg;

async function test() {
  const users = ["postgres", process.env.USERNAME || "admin", "msi"];
  for (const user of users) {
    const connStr = `postgresql://${user}@localhost:5432/postgres`;
    const pool = new Pool({ connectionString: connStr });
    try {
      const { rows } = await pool.query("select current_user, version()");
      console.log(`SUCCESS with user "${user}":`, rows[0]);
      await pool.end();
      return;
    } catch (e) {
      console.log(`Failed with user "${user}":`, e.message);
    } finally {
      await pool.end().catch(() => {});
    }
  }
}
test();
