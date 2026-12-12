/**
 * @fileoverview The shop's own details, printed at the top and bottom of every receipt.
 * Change the text here; nothing else needs touching.
 *
 * The logo is not set here: put the image at `src/assets/logo.png` (or `logo.jpg`) and it is
 * picked up automatically. No file there means no logo is printed.
 */
export const SHOP = {
    name: "HARITH PHARMACY & GROCERY",
    /** `false`: the name is printed only when there is no logo (the logo already shows it). */
    nameWithLogo: false,
    address: "Address line, Town",
    phone: "Mobile: 000 000 0000",
    /** Leave as an empty string to skip the line. */
    website: "",
    footer: "THANK YOU AND COME AGAIN"
};