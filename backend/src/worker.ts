import { NativeConnection, Worker } from '@temporalio/worker';
import { config } from './config';
import * as activities from './activities';

async function run(): Promise<void> {
  const connection = await NativeConnection.connect({
    address: config.TEMPORAL_ADDRESS,
  });

  const worker = await Worker.create({
    connection,
    workflowsPath: require.resolve('./workflows'),
    activities,
    taskQueue: config.TASK_QUEUE,
  });

  await worker.run();
}

run().catch((err: unknown) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});
