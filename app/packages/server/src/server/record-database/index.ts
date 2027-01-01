export {
  createRecordDatabase,
  fileSignature,
  recordsSchema,
  type CachedAgentRecord,
  type RecordDatabase,
} from "./internal/record-database.js";
export { backupBeforeRecordDatabase, RECORD_BACKUP_DIRECTORY } from "./internal/backup.js";
