import { z } from 'zod';

/** Allowed characters and length for identifiers (rejects paths, operators, spaces). */
const ID_BODY = '[A-Za-z0-9_-]{3,64}';

export const customerIdSchema = z.string().regex(new RegExp(`^${ID_BODY}$`));

/** Account IDs encode their type and owner: "cur_<customerId>" or "sav_<customerId>". */
export const accountIdSchema = z.string().regex(new RegExp(`^(cur|sav)_${ID_BODY}$`));
