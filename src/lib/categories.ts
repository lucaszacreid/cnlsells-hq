import { ACADEMY } from './mode';
const ACADEMY_CATEGORIES = [
  'Pitch & facility hire', 'Kit & equipment', 'Coaching (freelance)', 'Referees & match fees', 'League & tournament entry', 'Insurance',
  'DBS, badges & first aid', 'Travel & minibus', 'Marketing & promotion', 'Software & subscriptions', 'Phone & internet', 'Trophies & awards',
  'Accountancy & legal', 'Bank charges', 'Payment fees', 'Office & sundries', 'Other',
];
const RESELLER_CATEGORIES = [
  'Packaging & postage supplies', 'Postage & shipping', 'Platform & payment fees', 'Software & subscriptions', 'Phone & internet',
  'Rent & premises', 'Utilities', 'Equipment (stream kit, printers)', 'Marketing & promotion', 'Travel & vehicle',
  'Accountancy & legal', 'Bank charges', 'Insurance', 'Freelancers & casual staff', 'Referral rewards', 'Office & sundries', 'Other',
];
export const EXPENSE_CATEGORIES = ACADEMY ? ACADEMY_CATEGORIES : RESELLER_CATEGORIES;
