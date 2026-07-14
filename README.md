# IP / ASN / Prefix Lookup Web App

Simple static web app that:

- shows your public IP ("What is my IP")
- searches details for IP, ASN, prefix, or subnet input

## Run locally

From this folder, start a static server:

```powershell
python -m http.server 8080
```

Then open:

`http://localhost:8080`

## Input examples

- `8.8.8.8` (IP)
- `AS15169` or `15169` (ASN)
- `1.1.1.0/24` (prefix/subnet)
