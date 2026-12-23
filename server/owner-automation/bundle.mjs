import { readFileSync } from 'node:fs';

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const legacy = source('../studiob-apps-script.gs');
const validator = legacy.slice(legacy.indexOf('function validateReservation('), legacy.indexOf('function ownerEmail('));
if (!validator.startsWith('function validateReservation(')) throw Error('Missing booking validator');
const logo = readFileSync(new URL('./logo-mark.png', import.meta.url)).toString('base64');
process.stdout.write([source('Code.gs'), source('Guest.gs'), 'const LOGO_PNG="'+logo+'";', validator, source('Notice.gs'), source('Direct.gs')].join('\n'));
