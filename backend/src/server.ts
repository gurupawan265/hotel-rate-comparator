import express from 'express';
import cors from 'cors';
import { config } from './config';
import { suppliersRouter } from './suppliers';

export const app = express();

app.use(cors());
app.use(express.json());
app.use(suppliersRouter);

if (require.main === module) {
  app.listen(config.PORT, () => {
    console.log(`Server listening on http://localhost:${config.PORT}`);
  });
}
