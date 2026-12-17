# Third-Party Scientific Standards and Public-Domain Data Notices

`@selimcan/celestial-mechanics` is an original clean-room TypeScript implementation
built directly from published astronomical standards and public-domain numerical tables:

1. **IAU 2006 Precession and Frame Bias (P03)**
   - Capitaine, N., Wallace, P. T., and Chapront, J. (2003), "Expressions for IAU 2000
     precession quantities", *Astronomy & Astrophysics* 412, 567-586.
   - Wallace, P. T. and Capitaine, N. (2006), "Precession-nutation procedures consistent
     with IAU 2006 resolutions", *Astronomy & Astrophysics* 459, 981-985.
   - IERS Conventions (2010), IERS Technical Note No. 36, Chapter 5.

2. **IAU 2000B Abridged Nutation Series (77 Lunisolar Terms)**
   - McCarthy, D. D. and Luzum, B. J. (2003), "An abridged model of the
     precession-nutation of the celestial pole", *Celestial Mechanics and Dynamical
     Astronomy* 85, 37-49.
   - Fundamental Delaunay arguments from Simon, J.-L., Bretagnon, P., Chapront, J.,
     Chapront-Touze, M., Francou, G., and Laskar, J. (1994), *Astronomy & Astrophysics*
     282, 663-683.
   - Planetary fixed offsets (-0.135 mas in longitude, +0.388 mas in obliquity) for the
     bias-precession-nutation formulation per IERS Conventions (2003/2010).

3. **Relativistic Light Deflection and Stellar Aberration**
   - Kaplan, G. H. (2005), *The IAU Resolutions on Astronomical Reference Systems, Time
     Scales, and Earth Rotation Models*, U.S. Naval Observatory Circular No. 179
     (public domain, U.S. Government work).
   - Klioner, S. A. (2003), "A practical relativistic model for microarcsecond astrometry
     in space", *The Astronomical Journal* 125, 1580-1597.

4. **Approximate Planetary Keplerian Elements (Analytic Provider)**
   - Standish, E. M. and Williams, J. G. (1992), "Keplerian Elements for Approximate
     Positions of the Major Planets", NASA/JPL Solar System Dynamics Group
     (https://ssd.jpl.nasa.gov/planets/approx_pos.html, U.S. Government / NASA JPL
     public-domain tables).

5. **Truncated Lunar Ephemeris Series (Analytic Provider)**
   - Chapront-Touze, M. and Chapront, J. (1983), "The lunar ephemeris ELP 2000",
     *Astronomy & Astrophysics* 124, 50-62; primary ELP-2000/82B main problem tables
     published by IMCCE / Observatoire de Paris (top 60 terms each in longitude,
     latitude, and distance), together with the principal planetary and Earth-figure
     terms tabulated in Meeus, J. (1998), *Astronomical Algorithms*, Chapter 47.

6. **Reference Verification Values (Test Suite Only)**
   - Independent verification vectors and observer tables in `test/` were generated
     from the NASA/JPL Horizons On-Line Ephemeris System (https://ssd.jpl.nasa.gov/horizons/,
     public domain, U.S. Government / NASA JPL).
