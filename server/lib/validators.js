import { z } from 'zod';

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

// Indian mobile: 10 digits starting 6-9, optional +91 / 91 / 0 prefix. Normalised to +91XXXXXXXXXX.
export const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => v.replace(/^(\+91|91|0)(?=[6-9]\d{9}$)/, ''))
  .refine((v) => /^[6-9]\d{9}$/.test(v), 'Enter a valid 10-digit Indian mobile number')
  .transform((v) => `+91${v}`);

export const email = z.string().trim().toLowerCase().max(190).email('Enter a valid email address');
export const pincode = z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit pincode');
export const name = z.string().trim().min(2, 'Enter your name').max(120);
export const id = z.coerce.number().int().positive();
export const otp = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');

export const address = z
  .object({
    fullName: name,
    phone,
    line1: z.string().trim().min(3, 'Enter house / street').max(200),
    line2: z.string().trim().max(200).optional().default(''),
    landmark: z.string().trim().max(120).optional().default(''),
    city: z.string().trim().min(2).max(80),
    state: z.enum(INDIAN_STATES),
    pincode,
    type: z.enum(['home', 'work', 'other']).default('home'),
    isDefault: z.boolean().optional().default(false),
  })
  .strict();
