---
title: Vehicle Rental Web App
category: Software Engineering
order: 3
summary: "A rental desk on a hand-built Java server. No frameworks, only the JDK."
role: Solo developer
timeline: Sept 2026 – Present
stack: [Java, JDK HttpServer, HTML, JavaScript]
cover: ../../assets/projects/vehicle-rental-app/rental-confirmed.png
coverAlt: Metro Wheels dashboard after renting a Toyota Camry for four days, showing $180 in revenue
links:
  - label: Code
    href: https://github.com/MegersaLeliso/vehicle-rental-webapp
brief:
  metrics:
    - { value: "0", label: "frameworks" }
    - { value: "5", label: "JSON endpoints" }
    - { value: "3", label: "vehicle types" }
    - { value: "8 KB", label: "request limit" }
  pipeline:
    - { stage: "Request", detail: "Customer, plate, days" }
    - { stage: "Parse", detail: "Hand-written JSON parser", exit: "400: malformed or too large" }
    - { stage: "Lock", detail: "Check and update together" }
    - { stage: "Check", detail: "Each vehicle has its own rules", exit: "400: the reason, in words" }
    - { stage: "Rent", detail: "Price, record, update" }
  decisions:
    - { label: Hard part, text: "Rules that differ in kind: age for a car, license class for a truck." }
    - { label: Key decision, text: "Each vehicle type owns its pricing and eligibility." }
    - { label: Trade-off, text: "Everything lives in memory: simple, but a restart clears it." }
  coverCaption: "After a four-day Camry rental, with sample customers and vehicles."
---

### Who can rent what

The agency never checks the vehicle's type. It asks the vehicle.

| Vehicle | Rule |
| :-- | :-- |
| Car | Age 18 or over |
| Motorcycle | Age 21 or over, plus helmet certification on some bikes |
| Truck | Commercial license, at any age |

### Failure modes

Each drawer is one way this could go wrong, and what stops it.

<details>
<summary>Two clerks rent the same car</summary>

**Risk:** both see it as available and both succeed.

**Guard:** the server handles one request at a time, and the lookup, check and update also share one lock, so this stays safe if a thread pool is added.

**Code:** [`src/WebServer.java`](https://github.com/MegersaLeliso/vehicle-rental-webapp/blob/main/src/WebServer.java) and [`src/RentalAgency.java`](https://github.com/MegersaLeliso/vehicle-rental-webapp/blob/main/src/RentalAgency.java)

</details>

<details>
<summary>A rental isn't allowed</summary>

**Risk:** a silent `false` leaves staff guessing.

**Guard:** failures are checked exceptions, so the handler has to turn each one into a message.

**Code:** [`src/EligibilityException.java`](https://github.com/MegersaLeliso/vehicle-rental-webapp/blob/main/src/EligibilityException.java) and [`src/VehicleUnavailableException.java`](https://github.com/MegersaLeliso/vehicle-rental-webapp/blob/main/src/VehicleUnavailableException.java)

</details>

<details>
<summary>Someone sends a huge request</summary>

**Risk:** one request exhausts the server's memory.

**Guard:** the server reads at most 8 KB plus one byte, then rejects the request.

**Code:** [`src/WebServer.java`](https://github.com/MegersaLeliso/vehicle-rental-webapp/blob/main/src/WebServer.java)

</details>

### Known gaps

- No automated tests yet. Pricing and eligibility rules come first.
- No database. `RentalHistory` is the class to swap when adding one.

### Architecture

![Architecture: browser dashboard, Java HttpServer, and in-memory domain model](../../assets/projects/vehicle-rental-app/architecture.svg)
