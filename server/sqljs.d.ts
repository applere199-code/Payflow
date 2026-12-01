// Déclaration minimale pour sql.js (aucun types officiels dans le paquet).
declare module 'sql.js' {
  const initSqlJs: (options?: Record<string, unknown>) => Promise<any>;
  export default initSqlJs;
}
