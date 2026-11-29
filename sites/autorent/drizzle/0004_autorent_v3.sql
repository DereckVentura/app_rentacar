ALTER TABLE users ADD COLUMN profile_photo_key TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN google_subject TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX users_google_subject ON users(google_subject) WHERE google_subject IS NOT NULL;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN notification_preferences TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE reservations ADD COLUMN confirmed_at TEXT;
--> statement-breakpoint
ALTER TABLE reservations ADD COLUMN contact_phone TEXT;
--> statement-breakpoint
ALTER TABLE reservation_notifications ADD COLUMN tipo TEXT NOT NULL DEFAULT 'reserva';
--> statement-breakpoint
CREATE TABLE reservation_status_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT, reservation_id INTEGER NOT NULL, codigo TEXT NOT NULL,
 actor_id INTEGER, previous_status TEXT NOT NULL, current_status TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER reservation_v3_status AFTER UPDATE OF estado,deposit_due_at ON reservations
WHEN OLD.estado<>NEW.estado OR (NEW.estado='confirmada' AND OLD.deposit_due_at IS NOT NEW.deposit_due_at) BEGIN
 INSERT INTO reservation_status_history(reservation_id,codigo,actor_id,previous_status,current_status,note,created_at)
 VALUES(NEW.id,NEW.codigo,NEW.reviewed_by,OLD.estado,NEW.estado,NEW.review_note,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
 INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
 VALUES('status:'||NEW.id||':'||(SELECT MAX(id) FROM reservation_status_history WHERE reservation_id=NEW.id),
 NEW.user_id,NEW.codigo,COALESCE(NEW.review_note,'Tu reserva cambió de estado.'),strftime('%Y-%m-%dT%H:%M:%fZ','now'),
 CASE WHEN NEW.estado='pagada' THEN 'deposito' ELSE 'reserva' END);
 INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
 SELECT 'expired-admin:'||NEW.id||':'||id,id,NEW.codigo,'La reserva expiró sin depósito.',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'deposito'
 FROM users WHERE rol='administrador' AND NEW.estado='vencida';
END;
--> statement-breakpoint
CREATE TRIGGER reservation_v3_new AFTER INSERT ON reservations BEGIN
 INSERT OR IGNORE INTO reservation_notifications(event_key,user_id,codigo,message,created_at,tipo)
 SELECT 'new:'||NEW.id||':'||id,id,NEW.codigo,'Hay una nueva solicitud de reserva.',NEW.created_at,'reserva'
 FROM users WHERE rol='administrador';
END;
--> statement-breakpoint
CREATE TABLE reservation_removal_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER NOT NULL, codigo TEXT NOT NULL,
 reservation_id INTEGER NOT NULL, operation_key TEXT NOT NULL UNIQUE, removed_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE private_file_removals (object_key TEXT PRIMARY KEY, queued_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE web_push_subscriptions (
 endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
 registered_at TEXT NOT NULL, last_notice_id INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE android_push_subscriptions (
 token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
 registered_at TEXT NOT NULL, last_notice_id INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER reservation_v3_remove AFTER DELETE ON reservations BEGIN
 INSERT OR IGNORE INTO private_file_removals
 SELECT OLD.receipt_key,strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE OLD.receipt_key IS NOT NULL;
 INSERT OR IGNORE INTO private_file_removals
 SELECT front_key,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM driver_documents WHERE id=OLD.document_id AND NOT EXISTS (SELECT 1 FROM reservations WHERE document_id=OLD.document_id);
 INSERT OR IGNORE INTO private_file_removals
 SELECT back_key,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM driver_documents WHERE id=OLD.document_id AND back_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM reservations WHERE document_id=OLD.document_id);
 DELETE FROM driver_documents WHERE id=OLD.document_id AND NOT EXISTS (SELECT 1 FROM reservations WHERE document_id=OLD.document_id);
END;
