CREATE TABLE IF NOT EXISTS company_support_tickets (
  room_id TEXT NOT NULL,
  ticket_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (room_id, ticket_id),
  FOREIGN KEY (room_id, customer_id) REFERENCES company_customers(room_id, customer_id)
);
