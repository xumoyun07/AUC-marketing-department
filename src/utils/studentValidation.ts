export const INCLUDED_FIELD_TYPES = ['text', 'textarea', 'number', 'dropdown', 'email', 'password'];
export const EXCLUDED_FIELD_TYPES = ['date', 'checkbox', 'image'];

export interface ValidationError {
  field: string;
  violationType: 'MISSING_REQUIRED_FIELD' | 'INVALID_FORMAT' | 'INVALID_ENUM_VALUE' | 'DUPLICATE_IN_FILE' | 'DUPLICATE_IN_DATABASE';
  message: string;
}

export interface ValidationContext {
  existingIds: Set<string>; // Set of passport numbers or existing IDs
  seenIdsInBatch?: Set<string>; // Set of passport numbers seen in current batch file
  fragments: {
    id: string;
    label: string;
    field_type: string;
    is_required: boolean;
    mask?: string;
    options?: string[];
  }[];
}

/**
 * Validates a single student profile row.
 * Works identically for single-row forms and dynamic batch imports.
 */
export function validateStudentProfileRow(
  row: Record<string, string>,
  context: ValidationContext
): { valid: boolean; errors: ValidationError[] } {
  const errors: ValidationError[] = [];

  context.fragments.forEach((frag) => {
    // Treat undefined, null or empty spaces as empty string
    const val = (row[frag.id] !== undefined && row[frag.id] !== null) ? String(row[frag.id]).trim() : '';

    // 1. Required field check
    if (frag.is_required) {
      if (frag.field_type === 'checkbox') {
        if (val !== 'true' && val !== '1' && val.toLowerCase() !== 'yes') {
          errors.push({
            field: frag.id,
            violationType: 'MISSING_REQUIRED_FIELD',
            message: `Field '${frag.label}' must be checked or selected.`
          });
        }
      } else {
        if (!val) {
          errors.push({
            field: frag.id,
            violationType: 'MISSING_REQUIRED_FIELD',
            message: `Field '${frag.label}' is required.`
          });
        }
      }
    }

    if (val !== '') {
      // 2. Email format validation
      if ((frag.field_type === 'email' || frag.id === 'email') && !/\S+@\S+\.\S+/.test(val)) {
        errors.push({
          field: frag.id,
          violationType: 'INVALID_FORMAT',
          message: `Field '${frag.label}' has an invalid email format.`
        });
      }

      // 3. RegEx input mask check
      if (frag.mask) {
        try {
          const regex = new RegExp(frag.mask);
          if (!regex.test(val)) {
            errors.push({
              field: frag.id,
              violationType: 'INVALID_FORMAT',
              message: `Field '${frag.label}' failed validation pattern. Expected: ${frag.mask}`
            });
          }
        } catch (e) {
          console.error('Invalid mask RegEx expression:', frag.mask);
        }
      }

      // 4. Dropdown/enum values check
      if (frag.field_type === 'dropdown' && frag.options && frag.options.length > 0) {
        const matches = frag.options.some(opt => opt.trim().toLowerCase() === val.toLowerCase());
        if (!matches) {
          errors.push({
            field: frag.id,
            violationType: 'INVALID_ENUM_VALUE',
            message: `Field '${frag.label}' value must be one of: ${frag.options.join(', ')}`
          });
        }
      }
    }
  });

  // 5. Unique Passport / ID field validation (checks duplication)
  const passportField = context.fragments.find(f => 
    f.id === 'student_passport_number' || 
    f.label?.toLowerCase().includes('passport') || 
    f.label?.toLowerCase().includes('паспорт')
  );
  if (passportField) {
    const passportVal = (row[passportField.id] || '').trim().toLowerCase();
    if (passportVal) {
      // Check duplicate within the batch file/set
      if (context.seenIdsInBatch && context.seenIdsInBatch.has(passportVal)) {
        errors.push({
          field: passportField.id,
          violationType: 'DUPLICATE_IN_FILE',
          message: `Duplicate student passport number '${row[passportField.id]}' detected inside the uploaded file.`
        });
      }
      // Check duplicate against existing Database profiles
      else if (context.existingIds && context.existingIds.has(passportVal)) {
        errors.push({
          field: passportField.id,
          violationType: 'DUPLICATE_IN_DATABASE',
          message: `Passport number '${row[passportField.id]}' already exists in the student directory.`
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
