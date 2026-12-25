# Direct Door

**Direct Door** is a zero-brokerage, rental-only web platform built to connect students and working professionals directly with verified property owners.

## Features

- **Public & Auth**: Landing page with search, user sign-in, and account registration (Room Finder / Room Owner).
- **Room Finder (Tenant)**: Browse and filter rental listings, view property details, manage saved properties, track visits & enquiries, submit rental assistance requests, and compare subscription plans.
- **Room Owner**: Owner dashboard overview, manage listed properties (approved, pending, rejected, availability toggle), add/edit listings, and handle tenant enquiries & visit requests.
- **Platform Admin**: Overview dashboard, room owners directory, property listing moderation queue, rental assistance queue, complaints review, and subscription plan/activation management.

## Tech Stack

- **Frontend**: HTML5, CSS3, Vanilla JavaScript
- **Backend**: Planned (`Backend/` directory)

## Project Structure

```text
DirectDoor/
├── Backend/                  # Backend code (in progress)
└── Frontend/
    ├── CSS/                  # Stylesheets
    ├── JS/                   # JavaScript files
    │   └── register.js       # Registration script
    ├── Logo/                 # Brand logos (Direct-Door.png, Direct-Door-logo.png)
    ├── Pages/                # All HTML pages
    │   ├── index.html                        # Home page
    │   ├── all.html                          # Portal hub (quick links to all pages)
    │   ├── login.html                        # Sign in
    │   ├── register.html                     # Create account
    │   ├── browse.html                       # Browse & filter rentals
    │   ├── property-details.html             # Property details
    │   ├── tenant-dashboard.html             # Saved properties
    │   ├── tenant-visits-enquiries.html      # Tenant visits & enquiries
    │   ├── rental-assistance.html            # Tenant rental assistance
    │   ├── subscription.html                 # Subscription plans & membership
    │   ├── ownerDeshbord.html                # Owner dashboard
    │   ├── ManageProperty.html               # Owner listed properties
    │   ├── propertyEdit.html                 # Add / edit property
    │   ├── EnquiryVisit.html                 # Owner enquiries & visits
    │   ├── adminDeshboard.html               # Admin overview
    │   ├── ownerRegisterProperty.html        # Room owners directory
    │   ├── propertyList.html                 # Property moderation queue
    │   ├── RentalAssistance.html             # Admin assistance queue
    │   ├── complainReivew.html               # Complaints review
    │   └── ActivationSubscriptionPlane.html  # Admin plans & activations
```

## How to Run Locally

1. Clone the repository:
   ```bash
   git clone <your-repo-url>
   cd DirectDoor
   ```
2. Open `Frontend/Pages/index.html` in your browser (or use the **Live Server** extension in VS Code).
3. Use `Frontend/Pages/all.html` (also linked as **All Portals Hub** in the home footer) to jump between Tenant, Owner, and Admin pages.

## Project Status

- Frontend UI and page navigation flow are complete.
- Backend integration and full JavaScript functionality are next steps.
