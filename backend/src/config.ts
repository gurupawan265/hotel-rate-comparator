export const config = {
  PORT: Number(process.env.PORT ?? 4000),
  TEMPORAL_ADDRESS: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  SUPPLIER_BASE_URL: process.env.SUPPLIER_BASE_URL ?? 'http://localhost:4000',
  TASK_QUEUE: process.env.TASK_QUEUE ?? 'hotel-search',
} as const;
