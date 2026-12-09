CREATE TABLE refdata_tbmd_label (
  id VARCHAR(255) PRIMARY KEY,
  code VARCHAR(255),
  label VARCHAR(255)
);

CREATE TABLE interval (
  id VARCHAR(255) PRIMARY KEY,
  tbmd_label_id VARCHAR(255) REFERENCES refdata_tbmd_label(id),
  data TEXT
);

CREATE TABLE container (
  id VARCHAR(255) PRIMARY KEY,
  interval_id VARCHAR(255) REFERENCES interval(id),
  file_size BIGINT,
  file_format VARCHAR(255),
  data TEXT
);
