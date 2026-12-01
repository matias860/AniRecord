package com.animelist.backend.security;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.animelist.backend.service.CurrentUserService;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import jakarta.servlet.http.Cookie;

class SecurityFiltersTest {
    @Test void rejectsUnsafeApiRequestsWithoutTheApplicationHeader() throws Exception {
        var request = new MockHttpServletRequest("POST", "/api/library/1/progress/increment");
        var response = new MockHttpServletResponse();

        new CsrfRequestFilter().doFilter(request, response, new MockFilterChain());

        assertEquals(403, response.getStatus());
    }

    @Test void acceptsUnsafeApiRequestsWithTheApplicationHeader() throws Exception {
        var request = new MockHttpServletRequest("POST", "/api/library/1/progress/increment");
        request.addHeader(CsrfRequestFilter.HEADER, "1");
        var response = new MockHttpServletResponse();

        new CsrfRequestFilter().doFilter(request, response, new MockFilterChain());

        assertEquals(200, response.getStatus());
    }

    @Test void rejectsCrossSiteBrowserWritesEvenWithTheApplicationHeader() throws Exception {
        var request = new MockHttpServletRequest("POST", "/api/library/1/progress/increment");
        request.addHeader(CsrfRequestFilter.HEADER, "1");
        request.addHeader("Sec-Fetch-Site", "cross-site");
        var response = new MockHttpServletResponse();

        new CsrfRequestFilter().doFilter(request, response, new MockFilterChain());

        assertEquals(403, response.getStatus());
    }

    @Test void addsDefensiveHeadersAndPreventsApiCaching() throws Exception {
        var request = new MockHttpServletRequest("GET", "/api/auth/status");
        var response = new MockHttpServletResponse();

        new SecurityHeadersFilter().doFilter(request, response, new MockFilterChain());

        assertEquals("nosniff", response.getHeader("X-Content-Type-Options"));
        assertEquals("DENY", response.getHeader("X-Frame-Options"));
        assertEquals("private, no-store, max-age=0", response.getHeader("Cache-Control"));
    }

    @Test void limitsRepeatedAuthenticationAttempts() throws Exception {
        var filter = new RateLimitFilter("");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/auth/local-login");
            request.setRemoteAddr("192.0.2.10");
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(429, last.getStatus());
    }

    @Test void limitsRepeatedProfileUploadsPerSession() throws Exception {
        var filter = new RateLimitFilter("");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/profile/assets/avatar");
            request.setRemoteAddr("192.0.2.20");
            request.setCookies(new Cookie(CurrentUserService.COOKIE, "a".repeat(64)));
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(429, last.getStatus());
    }

    @Test void ignoresForgedVercelHeadersNowThatTheOriginUsesCloudflare() throws Exception {
        var filter = new RateLimitFilter("");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/auth/local-login");
            request.setRemoteAddr("192.0.2.35");
            request.addHeader("X-Vercel-Id", "gru1::abc");
            request.addHeader("X-Vercel-Forwarded-For", "198.51.100." + attempt);
            request.addHeader("X-Forwarded-For", "198.51.100." + attempt);
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(429, last.getStatus());
    }

    @Test void ignoresForwardedAddressesOutsideTheVercelProxy() throws Exception {
        var filter = new RateLimitFilter("");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/auth/local-login");
            request.setRemoteAddr("192.0.2.40");
            request.addHeader("X-Forwarded-For", "198.51.100." + attempt);
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(429, last.getStatus());
    }

    @Test void anArbitrarySessionCookieDoesNotRaiseTheIpLimit() throws Exception {
        var filter = new RateLimitFilter("");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/auth/local-login");
            request.setRemoteAddr("192.0.2.30");
            request.setCookies(new Cookie(CurrentUserService.COOKIE, String.format("%064d", attempt)));
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(429, last.getStatus());
    }

    @Test void usesCloudflareClientAddressesOnlyWithTheSharedProxySecret() throws Exception {
        var filter = new RateLimitFilter("trusted-secret");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/auth/local-login");
            request.setRemoteAddr("192.0.2.50");
            request.addHeader("X-AniRecord-Proxy", "trusted-secret");
            request.addHeader("X-Forwarded-For", "198.51.100." + attempt);
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(200, last.getStatus());
    }

    @Test void ignoresCloudflareClientAddressesWithAnInvalidProxySecret() throws Exception {
        var filter = new RateLimitFilter("trusted-secret");
        MockHttpServletResponse last = null;
        for (int attempt = 0; attempt < 13; attempt++) {
            var request = new MockHttpServletRequest("POST", "/api/auth/local-login");
            request.setRemoteAddr("192.0.2.60");
            request.addHeader("X-AniRecord-Proxy", "forged-secret");
            request.addHeader("X-Forwarded-For", "198.51.100." + attempt);
            last = new MockHttpServletResponse();
            filter.doFilter(request, last, new MockFilterChain());
        }
        assertEquals(429, last.getStatus());
    }
}
