import yargs, { Arguments } from 'yargs';
import { hideBin } from 'yargs/helpers';

import loadDotEnv from './env';
import apolloCommand from './apollo/command';
import collectionsCommand from './collections/command';
import compileCommand from './compile/command';
import deployCommand from './deploy/command';
import docgenCommand from './docgen/command';
import docsCommand from './docs/command';
import executeCommand from './execute/command';
import metadataCommand from './metadata/command';
import pullCommand from './pull/command';
import { Opts } from './options';
import { install as installCommand, repo as repoCommand } from './repo/command';
import testCommand from './test/command';
import projectsCommand from './projects/command';
import mergeCommand from './projects/merge';
import checkoutCommand from './projects/checkout';
import fetchCommand from './projects/fetch';

if (!process.env.IGNORE_DOT_ENV) {
  const env = loadDotEnv();
  if (env) {
    // Write the env so that the inner process can use it
    // This is just a convenience for logging back to the user
    process.env.$DOT_ENV_OVERRIDES = Object.keys(env).join(',');
  }
}

const y = yargs(hideBin(process.argv));

export const cmd = y
  // TODO Typescript hacks because signatures don't seem to align
  .command(executeCommand as any)
  .command(compileCommand as any)
  .command(collectionsCommand)
  .command(deployCommand as any)
  .command(installCommand) // allow install to run from the top as well as repo
  .command(repoCommand)
  .command(testCommand)
  .command(docsCommand)
  .command(apolloCommand)
  .command(metadataCommand as any)
  .command(docgenCommand as any)
  .command(pullCommand as any)
  .command(projectsCommand)
  .command(checkoutCommand)
  .command(mergeCommand)
  .command(fetchCommand as any)
  .command({
    command: 'version',
    describe:
      'Show the currently installed version of the CLI, compiler and runtime.',
    handler: (argv: Arguments<Partial<Opts>>) => {
      argv.command = 'version';
    },
  })
  .alias('v', 'version')
  .wrap(y.terminalWidth())
  .help() as yargs.Argv<Opts>;
