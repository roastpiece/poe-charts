import { errorFields, type createLogger } from '../src/lib/common/logger.ts';

export class CommandUsageError extends Error { }
export class CommandFailableError extends Error { }

export async function runCommand(log: ReturnType<typeof createLogger>, command: () => Promise<void>): Promise<void> {
	try {
		await command();
	} catch (error) {
		if (error instanceof CommandUsageError) {
			log.error('command.invalid_usage', error.message);
		} else if (error instanceof CommandFailableError) {
			log.warn('command.failable', error.message);
		} else {
			log.error('command.failed', 'Command failed', errorFields(error));
		}
		process.exitCode = 1;
	}
}
