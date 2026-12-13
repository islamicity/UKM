import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { UserProfile, UserRole } from '../types/islamicity';

export interface RoleCapabilitySpec {
  role: UserRole;
  title: string;
  scope: string;
  permissions: string[];
}

export function exportTeamRbacPdf(
  teamUsers: UserProfile[],
  roleCapabilities: RoleCapabilitySpec[],
  currentRole: string,
): void {
  const today = new Date().toISOString().slice(0, 10);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const activeCount = teamUsers.filter((u) => u.status === 'active').length;
  const inactiveCount = teamUsers.length - activeCount;

  // Clean Executive Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.setFont('helvetica', 'bold');
  doc.text('UKM ISLAMICITY 4B — DAFTAR PERAN & HAK AKSES PENGGUNA TIM (RBAC)', 14, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Tanggal Ekspor: ${today}  |  Total Pengguna: ${teamUsers.length} (${activeCount} Aktif, ${inactiveCount} Nonaktif)  |  Diekspor oleh Peran: ${currentRole}`,
    14,
    20,
  );

  const roleMap = new Map<UserRole, RoleCapabilitySpec>(
    roleCapabilities.map((spec) => [spec.role, spec]),
  );

  // Table 1: Role Capabilities Matrix
  autoTable(doc, {
    startY: 32,
    head: [['Kode Peran', 'Nama Peran', 'Lingkup Tanggung Jawab', 'Hak Akses & Kewenangan Sistem', 'Jumlah Akun']],
    body: roleCapabilities.map((spec) => {
      const count = teamUsers.filter((u) => u.role === spec.role).length;
      return [
        spec.role,
        spec.title,
        spec.scope,
        spec.permissions.join(' · '),
        `${count} akun`,
      ];
    }),
    styles: { fontSize: 8.5, cellPadding: 2.8, overflow: 'linebreak' },
    headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { font: 'courier', cellWidth: 28 },
      3: { cellWidth: 112 },
      4: { halign: 'right', cellWidth: 24 },
    },
    margin: { left: 14, right: 14 },
  });

  const afterMatrixY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 92;

  // Table 2: Registered Team Users & Assigned Permissions
  autoTable(doc, {
    startY: afterMatrixY + 7,
    head: [['No', 'Nama Lengkap', 'UID Pengguna', 'Unit / Departemen', 'Peran RBAC', 'Hak Akses Diberikan', 'Status']],
    body:
      teamUsers.length === 0
        ? [['-', 'Belum ada pengguna tim terdaftar', '-', '-', '-', '-', '-']]
        : teamUsers.map((member, idx) => {
            const spec = roleMap.get(member.role);
            return [
              String(idx + 1),
              member.displayName,
              member.uid,
              member.department,
              spec ? `${spec.title} (${member.role})` : member.role,
              spec ? spec.permissions.join(', ') : '-',
              member.status === 'active' ? 'Aktif' : 'Nonaktif',
            ];
          }),
    styles: { fontSize: 8, cellPadding: 2.5, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { font: 'courier', cellWidth: 42 },
      5: { cellWidth: 78 },
      6: { halign: 'center', cellWidth: 20 },
    },
    margin: { left: 14, right: 14 },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `UKM Islamicity 4B Superapp · Audit Kontrol Akses Berbasis Peran (RBAC) · Halaman ${i} dari ${pageCount}`,
      14,
      203,
    );
  }

  doc.save(`ukm-islamicity-4b-daftar-peran-rbac-${today}.pdf`);
}
