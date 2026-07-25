export interface User {
  id: string;
  full_name: string;
  email: string;
  role: 'vip_admin' | 'employee';
  custom_values?: Record<string, string>;
  photo_url?: string;
  identification_password?: string;
}

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'dropdown' | 'checkbox';

export interface FormFragment {
  id: string;
  form_id: string;
  label: string;
  field_type: FieldType;
  is_required: boolean;
  sort_order: number;
  options?: string[];
}

export interface Form {
  id: string;
  title: string;
  description: string | null;
  fragment_count?: number;
  fragments?: FormFragment[];
  is_employee_form?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface StudentProfile {
  id: string;
  created_by_name?: string;
  created_at: string;
  display_name?: string;
  photo_url?: string;
  values?: {
    label: string;
    field_type: FieldType;
    value: string;
  }[];
}

export interface Stats {
  employeeCount: number;
  profileCount: number;
  formCount: number;
  fragmentCount: number;
}
