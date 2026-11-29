ALTER TABLE reservations ADD COLUMN review_status TEXT CHECK (review_status IN ('publicada','omitida'));
--> statement-breakpoint
ALTER TABLE reservations ADD COLUMN review_message TEXT;
--> statement-breakpoint
ALTER TABLE reservations ADD COLUMN review_created_at TEXT;
--> statement-breakpoint
ALTER TABLE web_push_subscriptions ADD COLUMN p256dh TEXT;
--> statement-breakpoint
ALTER TABLE web_push_subscriptions ADD COLUMN auth_secret TEXT;
