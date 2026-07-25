import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'en' | 'ms';

interface LanguageContextProps {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextProps | undefined>(undefined);

// High-coverage English to Malay translation dictionary
const msTranslations: Record<string, string> = {
  // Navigation Menu / Sidebar & Header
  'Dashboard': 'Papan Pemuka',
  'Employee Accounts': 'Akaun Pekerja',
  'Student Profiles': 'Profil Pelajar',
  'Forms': 'Borang',
  'Audit Log': 'Log Audit',
  'Collapse Panel': 'Sembunyikan Panel',
  'Navigation Menu': 'Menu Navigasi',
  'University Marketing': 'Pemasaran Universiti',
  'Marketing Portal': 'Portal Pemasaran',
  'Internal Platform': 'Platform Dalaman',
  'Sign Out': 'Log Keluar',
  'My Account': 'Akaun Saya',
  'Home': 'Laman Utama',

  // Authentication Screen
  'Sign In': 'Log Masuk',
  'Please enter your internal credentials': 'Sila masukkan kelayakan dalaman anda',
  'Please enter your internal database credentials': 'Sila masukkan kelayakan pangkalan data dalaman anda',
  'Email Address': 'Alamat E-mel',
  'Password': 'Kata Laluan',
  'Password is required': 'Kata laluan diperlukan',
  'Email is required': 'Alamat e-mel diperlukan',
  'Please enter a valid email address': 'Sila masukkan alamat e-mel yang sah',
  'Password cannot be empty': 'Kata laluan tidak boleh kosong',
  'Signing in...': 'Log masuk...',
  'Logged in successfully': 'Berjaya log masuk',
  "Unlock access to the university's central database for marketing employees, forms templates, and prospective student profiles.": 'Buka kunci akses ke pangkalan data pusat universiti untuk pekerja pemasaran, templat borang, dan profil bakal pelajar.',
  'University Marketing Department. Confidential.': 'Jabatan Pemasaran Universiti. Sulit.',

  // Admin / VIP Dashboard Header / Badges / Actions
  'Administrator Stats': 'Statistik Pentadbir',
  'Live counts representing database collections and active team capacity': 'Jumlah langsung yang mewakili koleksi pangkalan data dan kapasiti pasukan aktif',
  'Registered prospects': 'Prospek berdaftar',
  'Active Employees': 'Pekerja Aktif',
  'System Templates': 'Templat Sistem',
  'Live Forms': 'Borang Langsung',
  'Custom Field Frag.': 'Frag. Medan Tersuai',
  'Active fields': 'Medan aktif',
  'Activity logs': 'Log aktiviti',
  'Database writes': 'Tulis pangkalan data',
  'System Active': 'Sistem Aktif',
  'Recent System Action Log': 'Log Tindakan Sistem Terkini',
  'A stream of actions executed on core templates, employees, and custom student forms': 'Aliran tindakan yang dilaksanakan pada templat teras, pekerja, dan borang pelajar tersuai',
  'Update My Profile Details': 'Kemaskini Butiran Profil Saya',
  'Edit My Profile Details': 'Sunting Butiran Profil Saya',
  'Current Password': 'Kata Laluan Semasa',
  'New Password (optional)': 'Kata Laluan Baru (pilihan)',
  'Leave blank if you do not want to alter password': 'Biarkan kosong jika anda tidak mahu menukar kata laluan',
  'Update Profile': 'Kemaskini Profil',
  'Saving...': 'Menyimpan...',
  'Profile updated successfully': 'Profil berjaya dikemas kini',
  'Profile updated.': 'Profil dikemas kini.',
  'Profile updated': 'Profil dikemas kini',
  'Password updated successfully': 'Kata laluan berjaya dikemas kini',
  'Student Directory': 'Direktori Pelajar',
  'Review, search, and manage student prospects enrolled in the university marketing system': 'Semak, cari, dan urus prospek pelajar yang didaftarkan dalam sistem pemasaran universiti',
  'Add Student Profile': 'Tambah Profil Pelajar',
  'Filter student profiles by display name...': 'Tapis profil pelajar mengikut nama paparan...',
  'No student profiles matched your query.': 'Tiada profil pelajar yang sepadan dengan carian anda.',
  'No student profiles created yet.': 'Tiada profil pelajar dicipta lagi.',
  'Student Display Name': 'Nama Paparan Pelajar',
  'Creator / Assigned Employee': 'Pencipta / Pekerja Ditugaskan',
  'Created Date': 'Tarikh Dicipta',
  'View': 'Lihat',
  'Edit': 'Sunting',

  // Forms / Layout Management
  'Form Layout Configuration': 'Konfigurasi Reka Letak Borang',
  'No core forms templates configured.': 'Tiada templat borang teras dikonfigurasikan.',
  'Form Title': 'Tajuk Borang',
  'Form Category': 'Kategori Borang',
  'Administrative Employee': 'Pekerja Pentadbiran',
  'Student Intake Prospect': 'Prospek Pengambilan Pelajar',
  'Manage Fields': 'Urus Medan',
  'Actions': 'Tindakan',

  // Employees page
  'Marketing Employee Accounts': 'Akaun Pekerja Pemasaran',
  'Create & manage accounts for employees with access to system intake profiles': 'Cipta & urus akaun untuk pekerja dengan akses ke profil pengambilan sistem',
  'Configure Fields': 'Konfigurasi Medan',
  'Create Employee': 'Tambah Pekerja',
  'Search employees by full name or email...': 'Cari pekerja mengikut nama penuh atau e-mel...',
  'Status:': 'Status:',
  'All Statuses': 'Semua Status',
  'Active Users': 'Pengguna Aktif',
  'Deactivated Users': 'Pengguna Dinahaktifkan',
  'Active': 'Aktif',
  'Inactive': 'Tidak Aktif',
  'No employees matched your filtering criteria.': 'Tiada pekerja yang sepadan dengan kriteria tapisan anda.',
  'No employee accounts created in the department database records.': 'Tiada akaun pekerja dicipta dalam rekod pangkalan data jabatan.',
  'Full Name': 'Nama Penuh',
  'Registered Date': 'Tarikh Berdaftar',
  'Status': 'Status',
  'Delete': 'Padam',

  // Employee creation / edit page
  'Create Employee Account': 'Cipta Akaun Pekerja',
  'Edit Employee Account': 'Sunting Akaun Pekerja',
  'General Information': 'Maklumat Am',
  'Employee Details': 'Butiran Pekerja',
  'Custom Dynamic Fields': 'Medan Dinamik Tersuai',
  'Specify the system parameters used to map this employee to other dynamic templates': 'Tentukan parameter sistem yang digunakan untuk memetakan pekerja ini ke templat dinamik yang lain',
  'Account Status': 'Status Akaun',
  'Active Account': 'Akaun Aktif',
  'Deactivated Account': 'Akaun Dinahaktifkan',
  'Full Name is required': 'Nama Penuh diperlukan',
  'Creating...': 'Mencipta...',
  'Updating Employee...': 'Mengemas Kini Pekerja...',
  'User password (will display after creation)': 'Kata laluan pengguna (akan dipaparkan selepas dicipta)',
  'Save Account': 'Simpan Akaun',
  'Cancel': 'Batal',

  // Student Profiles lists / views / edits
  'Student Intake Profiles': 'Profil Pengambilan Pelajar',
  'Review and record student registration details, contact methods, and fields.': 'Semak dan catatkan butiran pendaftaran pelajar, kaedah hubungan, dan medan.',
  'Search profiles by display name...': 'Cari profil mengikut nama paparan...',
  'Add Prospect Profile': 'Tambah Profil Prospek',
  'Filter student profiles...': 'Tapis profil pelajar...',
  'Assigned Operator': 'Operator Ditugaskan',
  'Profile Fields': 'Medan Profil',
  'Record created on': 'Rekod dicipta pada',
  'Delete Profile': 'Padam Profil',
  'Are you sure you want to delete this profile?': 'Adakah anda pasti mahu memadamkan profil ini?',
  'This action cannot be undone.': 'Tindakan ini tidak boleh diundurkan.',
  'Loading...': 'Memuatkan...',
  'Back': 'Kembali',
  'No dynamic custom profile values configured.': 'Tiada nilai profil tersuai dinamik dikonfigurasikan.',

  // Profile creation
  'Create Prospect Profile': 'Cipta Profil Prospek',
  'Fill in standard fields and dynamically active questions configured by system administrators.': 'Isikan medan standard dan soalan aktif secara dinamik yang dikonfigurasikan oleh pentadbir sistem.',
  'Profile Display Name': 'Nama Paparan Profil',
  'e.g. John Doe - Prospect': 'cth. John Doe - Prospek',
  'Display Name is required': 'Nama Paparan diperlukan',
  'Please fill out all required fields.': 'Sila isi semua medan yang diperlukan.',
  'Saving Profile...': 'Menyimpan Profil...',
  'Save Profile': 'Simpan Profil',
  'Configure Form Fields': 'Konfigurasi Medan Borang',
  'Design & arrange questions for active intake templates.': 'Reka & susun soalan untuk templat pengambilan aktif.',
  'Sort Order': 'Aturan Isihan',
  'Field Type': 'Jenis Medan',
  'Required': 'Diperlukan',
  'Add Field': 'Tambah Medan',
  'No fields added yet.': 'Tiada medan ditambah lagi.',
  'Add Field Fragment': 'Tambah Fragmen Medan',
  'Edit Field Fragment': 'Sunting Fragmen Medan',
  'Field Label': 'Label Medan',
  'Is Required': 'Adalah Diperlukan',
  'Options (comma-separated, for dropdown)': 'Pilihan (dipisahkan koma, untuk menu lungsur)',
  'Saving Field...': 'Menyimpan Medan...',
  'Delete Field Fragment': 'Padam Fragmen Medan',

  // General Toast / UI Messages
  'Profile created.': 'Profil dicipta.',
  'Profile deleted.': 'Profil dipadam.',
  'Form deleted.': 'Borang dipadam.',
  'Field added.': 'Medan ditambah.',
  'Field updated.': 'Medan dikemas kini.',
  'Field deleted.': 'Medan dipadam.',
  'Employee created.': 'Pekerja dicipta.',
  'Employee deleted.': 'Pekerja dipadam.',
  'Employee updated.': 'Pekerja dikemas kini.',
  'Failed to save': 'Gagal menyimpan',
  'Failed to load': 'Gagal memuatkan',
  'Success': 'Berjaya',
  'Warning': 'Amaran',
  'Confirmation': 'Pengesahan',

  // Form Field Names / Options / Common Strings
  'Text Input': 'Input Teks',
  'Long Text': 'Teks Panjang',
  'Number': 'Nombor',
  'Date Picker': 'Pemilih Tarikh',
  'Dropdown Menu': 'Menu Lungsur',
  'Checkbox Toggle': 'Suis Kotak Semak',
  'Text': 'Teks',
  'Textarea': 'Kawasan Teks',
  'Dropdown': 'Lungsur',
  'Checkbox': 'Kotak Semak',
  'Date': 'Tarikh',
  'Yes': 'Ya',
  'No': 'Tidak',

  // Audit Logs
  'System Audit Logs': 'Log Audit Sistem',
  'Immutable log recording all dynamic form layout modifications, employee credentials changes, and profile activity events.': 'Log tidak boleh diubah merakam semua pengubahsuaian reka letak borang dinamik, perubahan kelayakan pekerja, dan peristiwa aktiviti profil.',
  'No audit logs generated in this session.': 'Tiada log audit yang dihasilkan dalam sesi ini.',
  'Target / ID': 'Sasaran / ID',
  'Performed By': 'Dilakukan Oleh',
  'Timestamp': 'Set Cap Masa',

  // Dashboard & Advanced Analytics Missing Keys
  'Total Employees': 'Jumlah Pekerja',
  'Active system operators': 'Pengendali sistem aktif',
  'Total Student Profiles': 'Jumlah Profil Pelajar',
  'Awaiting conversion': 'Menunggu penukaran',
  'Total Forms': 'Jumlah Borang',
  'Templates configured': 'Templat dikonfigurasikan',
  'Active Fragments': 'Fragmen Aktif',
  'Custom schema inputs': 'Input skema tersuai',
  'VIP Administrator': 'Pentadbir VIP',
  'System Statistics & Deeper Analytics': 'Statistik Sistem & Analitis Lebih Mendalam',
  'Explore chronological registration progressions, security event weights, and template ratios': 'Terokai perkembangan pendaftaran kronologi, pemberat peristiwa keselamatan, dan nisbah templat',
  'Event Trends': 'Trend Peristiwa',
  'Types Weight': 'Pemberat Jenis',
  'Fields Coverage': 'Liputan Medan',
  'Total Audit Actions': 'Jumlah Tindakan Audit',
  'Layout Configuration': 'Konfigurasi Reka Letak',
  'Event classification': 'Klasifikasi peristiwa',
  'events': 'peristiwa',
  'Form Fragments (Custom Inputs)': 'Fragmen Borang (Input Tersuai)',
  'Avg Operations / Day': 'Purata Operasi / Hari',
  'operations': 'operasi',
  'Audit Trail Integrity': 'Integriti Jejak Audit',
  '100% Comprehensive': '100% Komprehensif',
  'Mean Fragmentation Ratio': 'Nisbah Purata Fragmentasi',
  'fields/form': 'medan/borang',
  'Network Integrity Speed': 'Kelajuan Integriti Rangkaian',
  'Trace offline verification verified (0.00ms)': 'Pengesahan luar talian disahkan (0.00ms)',
  'System Core Quick Actions': 'Tindakan Segera Teras Sistem',
  'Add New Employee': 'Tambah Pekerja Baru',
  'Register operator/staff with restricted workspace privileges': 'Daftar operator/kakitangan dengan keistimewaan ruang kerja terhad',
  'Team': 'Pasukan',
  'Customize input Forms': 'Sesuaikan Borang Input',
  'Configure schema layouts for prospect profiles registration': 'Konfigurasikan reka letak skema untuk pendaftaran profil prospek',
  'Templates': 'Templat',
  'Re-order Form Fragments': 'Susun Semula Fragmen Borang',
  'Dynamically drag and sort parameters in form structures': 'Seret dan isih parameter secara dinamik dalam struktur borang',
  'Drag-Sorting': 'Isihan-Seret',
  'Security Audit Trails': 'Jejak Audit Keselamatan',
  'Track, filter, and inspect operator logs and auth sequences': 'Jejak, tapis, dan semak log operator dan urutan pengesahan',
  'Security Logs': 'Log Keselamatan',
  'Untitled Profile': 'Profil Tanpa Tajuk',
  'Unknown Operator': 'Operator Tidak Dikenali',
  'View student profile details': 'Lihat butiran profil pelajar',
  'Edit student profile details': 'Sunting butiran profil pelajar',
  'Recent Activity': 'Aktiviti Terkini',
  'Last 5 employee accounts created': '5 akaun pekerja terakhir dicipta',
  'Manage Employees': 'Urus Pekerja',
  'No employee accounts created yet. Click \'Manage Employees\' to register one.': 'Tiada akaun pekerja dicipta lagi. Klik \'Urus Pekerja\' untuk mendaftar satu.',
  'My Profile Settings': 'Tetapan Profil Saya',
  'Manage your email and login password': 'Urus e-mel dan kata laluan log masuk anda',
  'System Administrator': 'Pentadbir Sistem',
  'New Password': 'Kata Laluan Baru',
  'Leave completely blank to keep password unchanged': 'Biarkan kosong sepenuhnya untuk mengekalkan kata laluan tanpa diubah',
  'Updating Details...': 'Mengemas Kini Butiran...',
  'Save Changes': 'Simpan Perubahan',
  'Marketing Employee': 'Pekerja Pemasaran',
  'My Profiles': 'Profil Saya',
  'Total Profiles': 'Jumlah Profil',
  'Quick Action': 'Tindakan Segera',
  'Add a new prospect details using the dynamically populated templates.': 'Tambah butiran prospek baru menggunakan templat yang diisi secara dinamik.',
  'Create Student Profile': 'Cipta Profil Pelajar',
  'Recent Profiles': 'Profil Terkini',
  'Last 5 active prospective student profiles': '5 profil bakal pelajar aktif terakhir',
  'View All Profiles': 'Lihat Semua Profil',
  'No student profiles registered yet. Open Quick Action to begin.': 'Tiada profil pelajar berdaftar lagi. Buka Tindakan Segera untuk bermula.',
  'My Account Settings': 'Tetapan Akaun Saya',
  'Track employee accounts': 'Jejak akaun pekerja',
  'View Profile': 'Lihat Profil',
  'Your profile details have been successfully updated!': 'Butiran profil anda telah berjaya dikemas kini!',
  'Failed to update profile details.': 'Gagal mengemas kini butiran profil.',
  'An error occurred while updating your profile.': 'Ralat berlaku semasa mengemas kini profil anda.',
  'Full Name is required.': 'Nama Penuh diperlukan.',
  'Email Address is required.': 'Alamat E-mel diperlukan.',
  'Password must be at least 8 characters long.': 'Kata laluan mestilah sekurang-kurangnya 8 aksara panjang.',
  'Loading Dashboard...': 'Memuatkan Papan Pemuka...',

  // Login page specific translations
  'Welcome Back': 'Selamat Kembali',
  'Sign in to your account': 'Log masuk ke akaun anda',
  'Internal Platform · Marketing Department': 'Platform Dalaman · Jabatan Pemasaran'
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => {
    const cached = localStorage.getItem('user_language');
    return (cached === 'ms' || cached === 'en') ? (cached as Language) : 'en';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('user_language', lang);
  };

  // Translation function
  const t = (key: string): string => {
    if (language === 'en') return key;
    return msTranslations[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
