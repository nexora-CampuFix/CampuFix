# CampuFix — Database Overview

## Database

PostgreSQL hosted on Supabase.

Prisma is used by the Express backend.

Prisma owns database schema migrations.

## Main Entities

- UserProfile
- Campus
- Block
- Floor
- Room
- MaintenanceCategory
- MaintenanceRequest
- RequestStatusHistory
- AssignmentHistory
- AuditLog

## Main Relationships

UserProfile:
- Has many submitted requests.
- May be assigned many requests as a technician.

Campus:
- Has many blocks.

Block:
- Belongs to a campus.
- Has many floors.

Floor:
- Belongs to a block.
- Has many rooms.

Room:
- Belongs to a floor.

MaintenanceCategory:
- Has many maintenance requests.

MaintenanceRequest:
- Belongs to a requester.
- Belongs to a campus.
- May reference a block, floor, and room.
- Belongs to a category.
- May have one assigned technician.
- Has many status history records.
- Has many assignment history records.

## Initial Reference Data

Campuses:
1. Engineering Faculty Campus
​2. Main Campus

Actual blocks, floors, and rooms must be supplied or managed by admins.

## Important Rules

- Email unique.
- Auth user reference unique.
- Requester relationship preserved.
- Technician assignment references a technician profile.
- Location hierarchy must be consistent.
- Status changes create history.
- Assignment changes create history.
- Historical records are not deleted when accounts are suspended.

## Privacy

Never expose requester identity to technicians.

Use explicit database selections and response DTOs.

Do not return raw ORM objects.
