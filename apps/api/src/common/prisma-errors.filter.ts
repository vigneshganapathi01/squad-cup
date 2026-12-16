import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../generated/prisma/client';

/** Friendly messages for database rule violations that slip past the service checks (e.g. a race). */
const UNIQUE_MESSAGES: Array<[RegExp, string]> = [
  [/managers|"Manager"/, 'This manager is already registered. Join using only the same mobile number, UID and email.'],
  [/game_uid/, 'A player UID is already in another team'],
  [/mobile/, 'A player mobile number is already in another team'],
  [/active_ign/, 'An In Game Name is already in another team'],
  [/active_name/, 'Team name already taken'],
  [/active_login_email/, 'The captain email is already used by another team'],
  [/active_slot_no/, 'That slot was just taken. Please try again'],
];

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaErrorsFilter implements ExceptionFilter {
  private readonly log = new Logger('Prisma');

  catch(err: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (err.code === 'P2002') {
      const target = JSON.stringify(err.meta ?? {});
      const hit = UNIQUE_MESSAGES.find(([re]) => re.test(target));
      res.status(HttpStatus.CONFLICT).json({ statusCode: 409, message: hit ? hit[1] : 'This already exists' });
      return;
    }
    if (err.code === 'P2025') {
      res.status(HttpStatus.NOT_FOUND).json({ statusCode: 404, message: 'Not found' });
      return;
    }
    this.log.error(`${err.code}: ${err.message}`);
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Something went wrong' });
  }
}
