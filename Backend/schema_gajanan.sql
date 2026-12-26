-- DirectDoor Gajanan Modules Schema (MySQL 8+, UTC)
-- Run AFTER Backend/schema.sql. All timestamps are stored in UTC.
-- Update queries set updated_at = UTC_TIMESTAMP() explicitly to avoid session timezone drift.
USE directdoor;

CREATE TABLE IF NOT EXISTS enquiries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  property_id BIGINT UNSIGNED NOT NULL,
  tenant_id BIGINT UNSIGNED NOT NULL,
  owner_id BIGINT UNSIGNED NOT NULL,
  message TEXT NOT NULL,
  owner_reply TEXT NULL,
  status ENUM('open', 'replied', 'closed') NOT NULL DEFAULT 'open',
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_enq_tenant (tenant_id, created_at),
  INDEX idx_enq_owner (owner_id, status, created_at),
  INDEX idx_enq_prop (property_id),
  CONSTRAINT fk_enq_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_enq_tenant FOREIGN KEY (tenant_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_enq_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS visit_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  property_id BIGINT UNSIGNED NOT NULL,
  tenant_id BIGINT UNSIGNED NOT NULL,
  owner_id BIGINT UNSIGNED NOT NULL,
  preferred_slot DATETIME NOT NULL,
  note VARCHAR(500) NULL,
  status ENUM('pending', 'accepted', 'declined', 'rescheduled', 'cancelled') NOT NULL DEFAULT 'pending',
  owner_note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_visit_tenant (tenant_id, created_at),
  INDEX idx_visit_owner (owner_id, status, preferred_slot),
  INDEX idx_visit_prop (property_id),
  CONSTRAINT fk_visit_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
  CONSTRAINT fk_visit_tenant FOREIGN KEY (tenant_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_visit_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS assistance_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tenant_id BIGINT UNSIGNED NOT NULL,
  service_type ENUM(
    'shortlisting',
    'rent_agreement',
    'police_verification',
    'packers_movers',
    'deposit_advisory',
    'other'
  ) NOT NULL,
  details TEXT NOT NULL,
  status ENUM('submitted', 'in_progress', 'resolved', 'cancelled') NOT NULL DEFAULT 'submitted',
  admin_note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_asst_tenant (tenant_id, created_at),
  INDEX idx_asst_status (status, created_at),
  CONSTRAINT fk_asst_tenant FOREIGN KEY (tenant_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS complaints (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reporter_id BIGINT UNSIGNED NOT NULL,
  property_id BIGINT UNSIGNED NULL,
  subject VARCHAR(160) NOT NULL,
  details TEXT NOT NULL,
  status ENUM('open', 'in_review', 'resolved') NOT NULL DEFAULT 'open',
  admin_note VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_comp_reporter (reporter_id),
  INDEX idx_comp_status (status, created_at),
  CONSTRAINT fk_comp_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_comp_property FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE SET NULL
) ENGINE=InnoDB;
